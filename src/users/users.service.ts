import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { CreditUserDto } from './dto/credit-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  // ساخت کاربر جدید
  async create(dto: CreateUserDto) {
    const { initialBalance, name, email } = dto;
    const initial = initialBalance ? new Prisma.Decimal(initialBalance) : new Prisma.Decimal(0);

    if (initial.isNegative()) {
      throw new ConflictException('initialBalance must not be negative');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            name,
            balance: initial,
          },
        });

        if (initial.greaterThan(0)) {
          await tx.transaction.create({
            data: {
              userId: user.id,
              type: 'CREDIT',
              amount: initial,
              reference: 'initial-balance',
            },
          });
        }

        return user;
      });
    } catch (error: unknown) {
      // کد P2002 نقض یکتایی — یعنی ایمیل تکراری است.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('email already exists');
      }
      throw error;
    }
  }

  // لیست کاربرها با موجودی‌شان — برای پنل ادمین
  async findAll() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        name: true,
        balance: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  // جزئیات یک کاربر با تراکنش‌هایش
  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });
    if (!user) {
      throw new NotFoundException('user not found');
    }
    return user;
  }

  // شارژ کردن حساب: زیاد شدن موجودی + ثبت تراکنش بستانکاری، در یک تراکنش
  async credit(id: string, dto: CreditUserDto) {
    const { reference, amount } = dto;
    const Amount = new Prisma.Decimal(amount);
    if (Amount.lessThanOrEqualTo(0)) {
      throw new ConflictException('amount must be greater than zero');
    }

    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('user not found');
    }

    // افزایش اتمی موجودی: خود پایگاه داده مقدار را زیاد می‌کند،
    const [updated, transaction] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { balance: { increment: amount } },
      }),
      this.prisma.transaction.create({
        data: {
          userId: id,
          type: 'CREDIT',
          amount,
          reference: reference ?? 'manual-credit',
        },
      }),
    ]);

    return { user: updated, transaction };
  }
}
