import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreatePaymentDto {
  @ApiProperty({ example: 'cm1234567890abcdef' })
  @IsString()
  userId: string;

  @ApiProperty({ example: '40000' })
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: 'amount must be a positive number with at most 2 decimal places',
  })
  amount: string;

  @ApiProperty({ example: 'INV-1001' })
  @IsString()
  @MaxLength(100)
  reference: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;
}
