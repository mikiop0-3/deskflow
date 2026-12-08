import { Injectable, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { createHash } from 'node:crypto';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly prefix = process.env.REDIS_KEY_PREFIX ?? 'deskflow:auth:';
  private readonly client = new Redis({
    host: process.env.REDIS_HOST ?? 'redis', port: Number(process.env.REDIS_PORT ?? 6379),
    lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 1,
    connectTimeout: 2000, commandTimeout: 2000,
  });
  constructor() { this.client.on('error', () => { /* Never print connection details. */ }); }
  async onModuleInit() {
    try { await this.client.connect(); } catch { throw new Error('Authentication storage unavailable.'); }
  }
  onModuleDestroy() { this.client.disconnect(); }
  private async safe<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); } catch { throw new ServiceUnavailableException('Authentication storage unavailable.'); }
  }
  revoked(jti: string) { return this.safe(async () => (await this.client.exists(`${this.prefix}revoked:${jti}`)) === 1); }
  revoke(jti: string, exp: number) {
    const ttl = Math.max(1, exp - Math.floor(Date.now() / 1000));
    return this.safe(() => this.client.set(`${this.prefix}revoked:${jti}`, '1', 'EX', ttl));
  }
  limit(scope: string, ip: string) {
    const key = `${this.prefix}limit:${scope}:${createHash('sha256').update(ip).digest('hex')}`;
    return this.safe(async () => Number(await this.client.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n", 1, key)));
  }
}
