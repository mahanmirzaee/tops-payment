import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { Channel, ConsumeMessage } from 'amqplib';
import Redis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { RabbitmqService } from '../queue/rabbitmq.service';
import { retryDelayMs, shouldSimulateFailure } from './failure-simulation';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

// پیام صف: همان چیزی که سرویس پرداخت موقع ثبت فرستاد.
interface PaymentMessage {
  paymentRequestId: string;
  userId: string;
  amount: string;
  reference: string;
  attempt: number;
  correlationId?: string;
}

// ورکر: پیام را از صف می‌گیرد و پردازش می‌کند.
@Injectable()
export class WorkerService implements OnModuleInit, OnModuleDestroy {
  private channel: Channel | null = null;
  private redis: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: RabbitmqService,
    private readonly config: ConfigService,
    @InjectPinoLogger(WorkerService.name)
    private readonly logger: PinoLogger,
  ) {}

  get maxAttempts(): number {
    return this.config.get<number>('MAX_RETRY_ATTEMPTS', 3);
  }

  get failPattern(): string {
    return this.config.get<string>('FAIL_REF_PATTERN', 'FAIL');
  }

  get retryBaseMs(): number {
    return this.config.get<number>('RETRY_BASE_DELAY_MS', 2000);
  }

  async onModuleInit() {
    // اتصال به ردیس. اگر وصل نشد، ورکر نمی‌میرد.
    try {
      const url = this.config.get<string>('REDIS_URL', 'redis://localhost:6381');
      this.redis = new Redis(url, {
        maxRetriesPerRequest: 1,
        lazyConnect: true,
      });
      await this.redis.connect().catch(() => undefined);
    } catch {
      this.logger.warn('[worker] redis unavailable, continuing without lock');
      this.redis = null;
    }

    this.channel = this.queue.getChannel();

    // این کار جلوی این را می‌گیرد که ورکر چند پرداخت را هم‌زمان قاطی کند.
    await this.channel.prefetch(1);

    await this.channel.consume(this.queue.queueName, (msg) => void this.handleMessage(msg), {
      noAck: false,
    });
  }

  async onModuleDestroy() {
    await this.redis?.quit().catch(() => undefined);
  }

  // گرفتن یک پیام از صف — این متد برای هر پیام یک بار صدا زده می‌شود.
  private async handleMessage(msg: ConsumeMessage | null) {
    if (!msg || !this.channel) {
      return;
    }
    const channel = this.channel;

    let payload: PaymentMessage;
    try {
      payload = JSON.parse(msg.content.toString()) as PaymentMessage;
    } catch {
      // پیام خراب است و هیچ وقت درست نمی‌شود.
      // تاییدش می‌کنیم تا دوباره برنگردد و صف قفل نشود.
      this.logger.error('[worker] invalid message, acking to drop it');
      channel.ack(msg);
      return;
    }

    const paymentId = payload.paymentRequestId;

    // قفل ردیس: اگر یک ورکر دیگر همین پرداخت را گرفته باشد، پیام را برمی‌گردانیم.
    // این قفل فقط کمکی است؛ اگر ردیس نبود، از این قدم رد می‌شویم.
    const lockKey = `payment:${paymentId}:lock`;
    let lockAcquired = true;
    if (this.redis) {
      try {
        const acquired = await this.redis.setnx(lockKey, '1');
        if (acquired === 1) {
          await this.redis.expire(lockKey, 30);
        }
        lockAcquired = acquired === 1;
      } catch {
        lockAcquired = true;
      }
    }
    if (!lockAcquired) {
      channel.nack(msg, false, true);
      return;
    }

    try {
      await this.processPayment(payload);
      // موفق یا ناموفق نهایی: پیام را تایید می‌کنیم تا از صف برود.
      channel.ack(msg);
    } catch (error) {
      // خطای فنی: دوباره تلاش می‌کنیم یا به صف نامه‌های مرده می‌فرستیم.
      await this.handleTechnicalFailure(channel, msg, payload, error);
    } finally {
      if (this.redis && lockAcquired) {
        await this.redis.del(lockKey).catch(() => undefined);
      }
    }
  }

  // پردازش اصلی یک پرداخت — این متد فقط خطای فنی را به بیرون می‌دهد.
  // موجودی ناکافی خطای فنی نیست، پس اینجا به ناموفق تبدیل می‌شود، نه خطا.
  private async processPayment(payload: PaymentMessage) {
    const amount = new Prisma.Decimal(payload.amount);

    const payment = await this.prisma.paymentRequest.findUnique({
      where: { id: payload.paymentRequestId },
    });
    if (!payment) {
      this.logger.warn(`[worker] payment ${payload.paymentRequestId} not found, skipping`);
      return;
    }

    // اگر این پرداخت قبلا موفق یا ناموفق شده، دوباره پردازشش نمی‌کنیم.
    // این قدم جلوی کسر دوباره را می‌گیرد، اگر پیام دوباره تحویل داده شد.
    if (payment.status === 'SUCCEEDED' || payment.status === 'FAILED') {
      this.logger.warn(`[worker] payment ${payment.id} already ${payment.status}, skipping`);
      return;
    }
    this.logger.info(
      {
        paymentId: payment.id,
        correlationId: payload.correlationId,
        attempt: payment.attempts + 1,
      },
      'processing payment',
    );
    // وضعیت به در حال پردازش تغییر می‌کند و رویدادش ثبت می‌شود.
    await this.prisma.$transaction(async (tx) => {
      await tx.paymentRequest.update({
        where: { id: payment.id },
        data: {
          status: 'PROCESSING',
          attempts: { increment: 1 },
        },
      });
      await tx.paymentEvent.create({
        data: {
          paymentRequestId: payment.id,
          type: 'PROCESSING_STARTED',
          message: 'payment processing started',
          attempt: payment.attempts + 1,
        },
      });
    });

    // شبیه‌سازی خطا: مرجع شامل الگوی خطا یا شانس بر اساس مبلغ.
    if (shouldSimulateFailure(payment.reference, amount, this.failPattern)) {
      throw new Error('simulated technical failure');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: { id: payment.userId, balance: { gte: amount } },
        data: { balance: { decrement: amount } },
      });

      // موجودی کافی نبود: پرداخت ناموفق می‌شود، خطای کاری است، نه فنی.
      if (updated.count === 0) {
        await tx.paymentRequest.update({
          where: { id: payment.id },
          data: {
            status: 'FAILED',
            failureReason: 'insufficient funds',
            failureKind: 'BUSINESS',
          },
        });
        await tx.paymentEvent.create({
          data: {
            paymentRequestId: payment.id,
            type: 'FAILED',
            message: 'insufficient funds',
          },
        });
        return { deducted: false };
      }

      // موجودی کم شد: تراکنش برداشت می‌سازیم و وضعیت موفق می‌شود.
      // یکتایی شناسه درخواست در تراکنش، جلوی برداشت دوباره را می‌گیرد.
      await tx.transaction.create({
        data: {
          userId: payment.userId,
          paymentRequestId: payment.id,
          type: 'DEBIT',
          amount,
          reference: payment.reference,
        },
      });
      await tx.paymentRequest.update({
        where: { id: payment.id },
        data: { status: 'SUCCEEDED' },
      });
      await tx.paymentEvent.create({
        data: {
          paymentRequestId: payment.id,
          type: 'SUCCEEDED',
          message: 'payment succeeded',
        },
      });
      return { deducted: true };
    });

    if (result.deducted) {
      this.logger.info(
        { paymentId: payment.id, correlationId: payload.correlationId, amount: amount.toString() },
        'payment succeeded',
      );
    } else {
      this.logger.warn(
        { paymentId: payment.id, correlationId: payload.correlationId },
        'payment failed: insufficient funds',
      );
    }
  }

  // خطای فنی: دوباره تلاش می‌کنیم یا پیام را به صف نامه‌های مرده می‌فرستیم.
  private async handleTechnicalFailure(
    channel: Channel,
    msg: ConsumeMessage,
    payload: PaymentMessage,
    error: unknown,
  ) {
    const paymentId = payload.paymentRequestId;
    const message = error instanceof Error ? error.message : String(error);

    // شماره تلاش را از پایگاه داده می‌خوانیم، نه از پیام.
    const payment = await this.prisma.paymentRequest.findUnique({
      where: { id: paymentId },
    });
    const attempts = payment?.attempts ?? payload.attempt + 1;

    if (attempts < this.maxAttempts) {
      await this.prisma.paymentEvent
        .create({
          data: {
            paymentRequestId: paymentId,
            type: 'RETRY_TRIGGERED',
            message: `technical failure: ${message}`,
            attempt: attempts,
          },
        })
        .catch(() => undefined);

      const delay = retryDelayMs(attempts, this.retryBaseMs);
      this.logger.warn(
        {
          paymentId,
          correlationId: payload.correlationId,
          attempts,
          maxAttempts: this.maxAttempts,
          delayMs: delay,
        },
        'technical failure, retrying',
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
      channel.nack(msg, false, true);
      return;
    }

    // سه بار تلاش کردیم و نشد: پرداخت را ناموفق می‌کنیم و پیام را رد می‌کنیم.
    // رد کردن بدون برگرداندن، پیام را به صف نامه‌های مرده می‌فرستد.
    await this.prisma
      .$transaction(async (tx) => {
        await tx.paymentRequest.update({
          where: { id: paymentId },
          data: {
            status: 'FAILED',
            failureReason: message,
            failureKind: 'TECHNICAL',
          },
        });
        await tx.paymentEvent.create({
          data: {
            paymentRequestId: paymentId,
            type: 'FAILED',
            message: `technical failure after ${attempts} attempts: ${message}`,
            attempt: attempts,
          },
        });
      })
      .catch(() => undefined);

    this.logger.error(
      { paymentId, correlationId: payload.correlationId, attempts },
      'payment failed after retries, sending to DLQ',
    );
    channel.nack(msg, false, false);
  }
}
