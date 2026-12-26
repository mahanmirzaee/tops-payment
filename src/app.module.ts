import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { HealthController } from './health.controller';
import { QueueModule } from './queue/queue.module';
import { PaymentsModule } from './payments/payments.module';
import { WorkerModule } from './worker/worker.module';
import { AdminModule } from './admin/admin.module';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV !== 'production' ? 'debug' : 'info',
        genReqId: (req) => (req.headers['x-correlation-id'] as string) ?? randomUUID(),
        serializers: {
          req: (req: { id: string; method: string; url: string }) => ({
            id: req.id,
            method: req.method,
            url: req.url,
          }),
          res: (res: { statusCode: number }) => ({
            statusCode: res.statusCode,
          }),
        },
        transport:
          process.env.LOG_TO_LOKI === 'true'
            ? {
                targets: [
                  {
                    target: 'pino-pretty',
                    options: { singleLine: true },
                    level: 'debug',
                  },
                  {
                    target: 'pino-loki',
                    options: {
                      host: 'http://localhost:3100',
                      labels: { service: 'tops-payment' },
                    },
                    level: 'info',
                  },
                ],
              }
            : process.env.NODE_ENV !== 'production'
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
      },
    }),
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
