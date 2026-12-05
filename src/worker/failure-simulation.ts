import { Prisma } from '@prisma/client';

// شبیه‌سازی خطا جای درگاه واقعی

export function shouldSimulateFailure(
  reference: string,
  amount: Prisma.Decimal,
  failPattern: string,
  random: () => number = Math.random,
): boolean {
  if (failPattern && reference.includes(failPattern)) {
    return true;
  }

  // شانس خطا بر اساس مبلغ:
  const value = amount.toNumber();
  let probability = 0.05;
  if (value >= 200_000) {
    probability = 0.3;
  } else if (value >= 50_000) {
    probability = 0.15;
  }

  return random() < probability;
}

// فاصله تلاش دوباره: دو ثانیه ضرب در شماره تلاش.

export function retryDelayMs(attempt: number, baseMs: number): number {
  return baseMs * Math.max(1, attempt);
}
