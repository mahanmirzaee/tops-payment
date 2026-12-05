import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreditUserDto {
  @ApiProperty()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: 'amount must be a positive number with at most 2 decimal places',
  })
  amount: string;

  @ApiProperty({ example: 'charge-001', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;
}
