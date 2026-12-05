import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RabbitmqService } from '../queue/rabbitmq.service';
import { CreatePaymentDto } from './dto/create-payment.dto';

// سرویس پرداخت: ثبت درخواست و فرستادن آن به صف.

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: RabbitmqService,
  ) {}

  async create(dto: CreatePaymentDto) {
    const { reference, description, userId } = dto;
    const amount = new Prisma.Decimal(dto.amount);
    if (amount.lessThanOrEqualTo(0)) {
      throw new ConflictException('amount must be greater than zero');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('user not found');
    }

    const idempotencyKey = dto.idempotencyKey ?? randomUUID();

    const existing = await this.prisma.paymentRequest.findUnique({
      where: { idempotencyKey },
      include: { events: { orderBy: { createdAt: 'asc' } } },
    });
    if (existing) {
      return existing;
    }

    // ساخت درخواست و رویداد ساخته شد در یک تراکنش پایگاه داده
    const payment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.paymentRequest.create({
        data: {
          userId,
          amount,
          reference,
          description,
          status: 'PENDING',
          idempotencyKey,
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentRequestId: created.id,
          type: 'CREATED',
          message: 'payment request created',
        },
      });

      return created;
    });

    // فرستادن به صف — بعد از ثبت در پایگاه داده
    const published = await this.queue
      .publish(this.queue.queueName, {
        paymentRequestId: payment.id,
        userId: payment.userId,
        amount: payment.amount.toString(),
        reference: payment.reference,
        attempt: 0,
      })
      .catch((error: unknown) => {
        this.logger.error(
          `failed to publish payment ${payment.id}`,
          error instanceof Error ? error.stack : String(error),
        );
        return false;
      });

    // اگر فرستادن به صف خطا خورد، درخواست در وضعیت در انتظار می‌ماند.
    // مشتری با همان کلید یکتایی دوباره تلاش می‌کند و درخواست قبلی را می‌گیرد.
    if (!published) {
      throw new ServiceUnavailableException(
        'payment is stored as PENDING but could not be queued, retry with the same idempotencyKey',
      );
    }

    // پیام به صف رفت: وضعیت به در صف تغییر می‌کند و رویدادش ثبت می‌شود.
    return this.prisma.$transaction(async (tx) => {
      const queued = await tx.paymentRequest.update({
        where: { id: payment.id },
        data: { status: 'QUEUED' },
      });

      await tx.paymentEvent.create({
        data: {
          paymentRequestId: payment.id,
          type: 'QUEUED',
          message: 'payment request queued',
        },
      });

      return queued;
    });
  }

  // جزئیات یک پرداخت با رویدادهایش
  async findOne(id: string) {
    const payment = await this.prisma.paymentRequest.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, email: true, name: true, balance: true },
        },
        transaction: true,
        events: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!payment) {
      throw new NotFoundException('payment not found');
    }
    return payment;
  }

  // لیست پرداخت‌ها — با فیلتر کاربر و وضعیت
  async findAll(userId?: string, status?: string) {
    return this.prisma.paymentRequest.findMany({
      where: {
        ...(userId ? { userId } : {}),
        ...(status ? { status: status as never } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: { events: { orderBy: { createdAt: 'asc' } } },
    });
  }
}
