import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqp from 'amqplib';

// سرویس صف: اتصال به ربیت‌ام‌کیو و فرستادن پیام.

@Injectable()
export class RabbitmqService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitmqService.name);
  private connection: amqp.ChannelModel | null = null;
  private channel: amqp.Channel | null = null;

  constructor(private readonly config: ConfigService) {}

  get queueName(): string {
    return this.config.get<string>('RABBITMQ_QUEUE', 'payment_requests');
  }

  get dlqName(): string {
    return this.config.get<string>('RABBITMQ_DLQ', 'payment_requests_dlq');
  }

  async onModuleInit() {
    const url = this.config.get<string>('RABBITMQ_URL', 'amqp://guest:guest@localhost:5673');
    this.connection = await amqp.connect(url);
    this.channel = await this.connection.createChannel();

    const channel = this.channel;

    await channel.assertQueue(this.dlqName, { durable: true });
    await channel.assertQueue(this.queueName, {
      durable: true,
      deadLetterExchange: '',
      deadLetterRoutingKey: this.dlqName,
    });

    this.logger.log(`[queue] connected, queue=${this.queueName}`);
  }

  async onModuleDestroy() {
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
  }

  // فرستادن یک پیام به صف اصلی
  async publish(queue: string, payload: unknown): Promise<boolean> {
    if (!this.channel) {
      throw new Error('RabbitMQ channel is not ready');
    }
    const body = Buffer.from(JSON.stringify(payload));
    return this.channel.sendToQueue(queue, body, {
      persistent: true,
      contentType: 'application/json',
    });
  }

  // گرفتن کانال برای ورکر
  getChannel(): amqp.Channel {
    if (!this.channel) {
      throw new Error('RabbitMQ channel is not ready');
    }
    return this.channel;
  }
}
