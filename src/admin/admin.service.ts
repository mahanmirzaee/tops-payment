import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// دوره گزارش: روز، ماه یا سال
export type ReportPeriod = 'day' | 'month' | 'year';

// یک ردیف گزارش: یک دوره، یک نوع تراکنش، تعداد و جمع مبلغ
export interface SummaryRow {
  period: Date;
  type: 'CREDIT' | 'DEBIT';
  count: number;
  total: string;
}

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(period: ReportPeriod): Promise<SummaryRow[]> {
    const allowed: ReportPeriod[] = ['day', 'month', 'year'];
    const safePeriod = allowed.includes(period) ? period : 'day';

    const rows = await this.prisma.$queryRaw<SummaryRow[]>`
      SELECT
        date_trunc(${safePeriod}, "createdAt") AS period,
        type,
        COUNT(*)::int AS count,
        COALESCE(SUM(amount), 0)::text AS total
      FROM transactions
      GROUP BY 1, 2
      ORDER BY 1 DESC
      LIMIT 100
    `;
    return rows;
  }

  async getPaymentStats() {
    return this.prisma.paymentRequest.groupBy({
      by: ['status'],
      _count: { _all: true },
    });
  }

  // لیست کاربرها با موجودی و جمع ورودی و خروجی هر کاربر
  async listUsers() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        name: true,
        balance: true,
        createdAt: true,
        _count: {
          select: { paymentRequests: true, transactions: true },
        },
      },
    });

    // جمع تراکنش‌ها به تفکیک کاربر و نوع
    const totals = await this.prisma.transaction.groupBy({
      by: ['userId', 'type'],
      _sum: { amount: true },
    });

    return users.map((user) => {
      const credited = totals.find((t) => t.userId === user.id && t.type === 'CREDIT')?._sum.amount;
      const debited = totals.find((t) => t.userId === user.id && t.type === 'DEBIT')?._sum.amount;
      return {
        ...user,
        totalCredited: (credited ?? new Prisma.Decimal(0)).toString(),
        totalDebited: (debited ?? new Prisma.Decimal(0)).toString(),
      };
    });
  }

  // جزئیات یک کاربر: اطلاعات، تراکنش‌ها و پرداخت‌ها
  async getUserDetail(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        transactions: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
        paymentRequests: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            transaction: true,
            events: { orderBy: { createdAt: 'asc' } },
          },
        },
      },
    });
    if (!user) {
      throw new NotFoundException('user not found');
    }

    // جمع ورودی و خروجی فقط همین کاربر
    const totals = await this.prisma.transaction.groupBy({
      by: ['type'],
      where: { userId: id },
      _sum: { amount: true },
    });
    const credited = totals.find((t) => t.type === 'CREDIT')?._sum.amount;
    const debited = totals.find((t) => t.type === 'DEBIT')?._sum.amount;

    return {
      ...user,
      totalCredited: (credited ?? new Prisma.Decimal(0)).toString(),
      totalDebited: (debited ?? new Prisma.Decimal(0)).toString(),
    };
  }
}
