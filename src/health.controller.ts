import { Controller, Get } from '@nestjs/common';

// یک اندپوینت ساده برای اینکه بفهمیم سرور زنده است یا نه.
@Controller()
export class HealthController {
  @Get('health')
  health() {
    return { ok: true, service: 'tops-payment' };
  }
}
