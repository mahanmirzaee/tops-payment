import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { HealthController } from './health.controller';
import { QueueModule } from './queue/queue.module';
import { PaymentsModule } from './payments/payments.module';
import { WorkerModule } from './worker/worker.module';
import { AdminModule } from './admin/admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    UsersModule,
    QueueModule,
    PaymentsModule,
    WorkerModule,
    AdminModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
