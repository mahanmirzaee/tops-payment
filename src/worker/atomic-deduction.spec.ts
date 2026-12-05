import 'dotenv/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

describe('atomic deduction', () => {
  let prisma: PrismaService;
  let userId: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();

    const user = await prisma.user.create({
      data: {
        email: `atomic-test-${Date.now()}@test.com`,
        name: 'Atomic Test',
        balance: new Prisma.Decimal(100_000),
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    // پاک کردن داده تست: اول تراکنش‌ها، بعد کاربر.
    await prisma.transaction.deleteMany({ where: { userId } });
    await prisma.paymentRequest.deleteMany({ where: { userId } });
    await prisma.user.delete({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it('دو کم کردن هم‌زمان هشتاد هزار، فقط یکی موفق می‌شود', async () => {
    const amount = new Prisma.Decimal(80_000);

    // همان دستور شرطی ورکر، دو بار هم‌زمان:
    // فقط اگر موجودی بیشتر یا مساوی مبلغ بود، کم کن.
    const deduct = () =>
      prisma.user.updateMany({
        where: { id: userId, balance: { gte: amount } },
        data: { balance: { decrement: amount } },
      });

    const [first, second] = await Promise.all([deduct(), deduct()]);

    // یکی باید یک رکورد عوض کرده باشد، دیگری صفر.
    // ترتیب مهم نیست: یکی موفق می‌شود، یکی نه.
    const counts = [first.count, second.count].sort();
    expect(counts).toEqual([0, 1]);

    const user = await prisma.user.findUnique({ where: { id: userId } });
    expect(user?.balance.toString()).toBe('20000');
  });

  it('کم کردن بیشتر از موجودی، هیچ چیز را عوض نمی‌کند', async () => {
    // موجودی الان بیست هزار است، مبلغ دویست هزار است.
    const updated = await prisma.user.updateMany({
      where: { id: userId, balance: { gte: new Prisma.Decimal(200_000) } },
      data: { balance: { decrement: new Prisma.Decimal(200_000) } },
    });
    expect(updated.count).toBe(0);

    const user = await prisma.user.findUnique({ where: { id: userId } });
    expect(user?.balance.toString()).toBe('20000');
  });
});
