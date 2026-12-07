import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<{ status: 'ok'; api: 'up'; database: 'up' }> {
    let timeout: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Database health check timed out.')), 2000);
        }),
      ]);
      return { status: 'ok', api: 'up', database: 'up' };
    } catch {
      throw new ServiceUnavailableException({ status: 'error', api: 'up', database: 'down' });
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
}
