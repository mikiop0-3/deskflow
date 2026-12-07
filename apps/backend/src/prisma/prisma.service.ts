import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL must be configured.');
    super({
      adapter: new PrismaPg({
        connectionString,
        connectionTimeoutMillis: 2000,
        query_timeout: 2000,
      }),
    });
  }

  // Prisma connects lazily, so /health can report 503 while PostgreSQL is down.
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
