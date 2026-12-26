import { Body, Controller, Get, Param, Post, Query, Req, UseInterceptors } from '@nestjs/common';
import { NoFilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post()
  @ApiOperation({ summary: 'ثبت درخواست پرداخت' })
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({ type: CreatePaymentDto })
  @UseInterceptors(NoFilesInterceptor())
  create(@Body() dto: CreatePaymentDto, @Req() req: { id?: string }) {
    return this.paymentsService.create(dto, req.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'جزئیات یک پرداخت' })
  findOne(@Param('id') id: string) {
    return this.paymentsService.findOne(id);
  }

  @Get()
  @ApiOperation({ summary: 'لیست پرداخت‌ها' })
  findAll(@Query('userId') userId?: string, @Query('status') status?: string) {
    return this.paymentsService.findAll(userId, status);
  }
}
