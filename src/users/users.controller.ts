import { Body, Controller, Get, Param, Post, UseInterceptors } from '@nestjs/common';
import { NoFilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateUserDto } from './dto/create-user.dto';
import { CreditUserDto } from './dto/credit-user.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({ type: CreateUserDto })
  @UseInterceptors(NoFilesInterceptor())
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  @Post(':id/credit')
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({ type: CreditUserDto })
  @UseInterceptors(NoFilesInterceptor())
  credit(@Param('id') id: string, @Body() dto: CreditUserDto) {
    return this.usersService.credit(id, dto);
  }
}
