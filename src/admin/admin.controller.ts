import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from './admin.guard';
import { AdminService, ReportPeriod } from './admin.service';

@ApiTags('admin')
@ApiHeader({
  name: 'x-admin-token',
  required: true,
})
@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('summary')
  @ApiOperation({ summary: 'جمع ورودی و خروجی به تفکیک روز، ماه یا سال' })
  getSummary(@Query('period') period?: string) {
    const safePeriod: ReportPeriod = period === 'month' || period === 'year' ? period : 'day';
    return this.adminService.getSummary(safePeriod);
  }

  @Get('payments/stats')
  @ApiOperation({ summary: 'شمارش پرداخت‌ها به تفکیک وضعیت' })
  getPaymentStats() {
    return this.adminService.getPaymentStats();
  }

  @Get('users')
  @ApiOperation({ summary: 'لیست کاربرها با موجودی و جمع ورودی و خروجی' })
  listUsers() {
    return this.adminService.listUsers();
  }

  @Get('users/:id')
  @ApiOperation({ summary: 'جزئیات یک کاربر با تراکنش‌ها و پرداخت‌ها' })
  getUserDetail(@Param('id') id: string) {
    return this.adminService.getUserDetail(id);
  }
}
