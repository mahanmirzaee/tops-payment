import { Prisma } from '@prisma/client';
import { retryDelayMs, shouldSimulateFailure } from './failure-simulation';

// تست واحد شبیه‌سازی خطا — تیکه تست
// این تست‌ها به پایگاه داده و صف نیاز ندارند، چون تابع خالص است.
// تابع تصادفی را خودمان می‌دهیم تا نتیجه قطعی باشد، نه شانسی.
// مثلا به جای تابع تصادفی واقعی، عدد ثابت سه صدم را می‌دهیم.
describe('shouldSimulateFailure', () => {
  const amount = (value: number) => new Prisma.Decimal(value);

  it('مرجع شامل الگوی خطا باشد، همیشه خطا می‌دهد', () => {
    expect(shouldSimulateFailure('INV-FAIL-1', amount(10_000), 'FAIL', () => 0.99)).toBe(true);
  });

  it('مبلغ کم باشد، شانس پنج درصد است: عدد سه صدم خطا می‌دهد', () => {
    expect(shouldSimulateFailure('INV-1', amount(40_000), 'FAIL', () => 0.03)).toBe(true);
  });

  it('مبلغ کم باشد، شانس پنج درصد است: عدد بیست صدم خطا نمی‌دهد', () => {
    expect(shouldSimulateFailure('INV-1', amount(40_000), 'FAIL', () => 0.2)).toBe(false);
  });

  it('مبلغ صد هزار باشد، شانس پانزده درصد است: عدد ده صدم خطا می‌دهد', () => {
    expect(shouldSimulateFailure('INV-1', amount(100_000), 'FAIL', () => 0.1)).toBe(true);
  });

  it('مبلغ صد هزار باشد، شانس پانزده درصد است: عدد هشتاد صدم خطا نمی‌دهد', () => {
    expect(shouldSimulateFailure('INV-1', amount(100_000), 'FAIL', () => 0.8)).toBe(false);
  });

  it('مبلغ سیصد هزار باشد، شانس سی درصد است: عدد بیست و پنج صدم خطا می‌دهد', () => {
    expect(shouldSimulateFailure('INV-1', amount(300_000), 'FAIL', () => 0.25)).toBe(true);
  });

  it('مبلغ سیصد هزار باشد، شانس سی درصد است: عدد پنجاه صدم خطا نمی‌دهد', () => {
    expect(shouldSimulateFailure('INV-1', amount(300_000), 'FAIL', () => 0.5)).toBe(false);
  });
});

describe('retryDelayMs', () => {
  it('تلاش اول دو ثانیه صبر می‌کند', () => {
    expect(retryDelayMs(1, 2000)).toBe(2000);
  });

  it('تلاش دوم چهار ثانیه صبر می‌کند', () => {
    expect(retryDelayMs(2, 2000)).toBe(4000);
  });

  it('تلاش سوم شش ثانیه صبر می‌کند', () => {
    expect(retryDelayMs(3, 2000)).toBe(6000);
  });

  it('شماره تلاش صفر باشد، فاصله صفر نمی‌شود', () => {
    expect(retryDelayMs(0, 2000)).toBe(2000);
  });
});
