import { Injectable, Logger } from '@nestjs/common';
import type { DashboardResponse } from '../common/responses';
import { RedisService } from '../security/redis.service';

const ttl = 60;
const storeIfCurrent = `
  if (redis.call('GET', KEYS[1]) or '0') ~= ARGV[1] then return 0 end
  return redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3])
`;

@Injectable()
export class DashboardCache {
  private readonly log = new Logger(DashboardCache.name);
  private readonly key = (process.env.REDIS_KEY_PREFIX ?? 'deskflow:') + 'dashboard:counts';
  private readonly generation = this.key + ':generation';

  constructor(private readonly redis: RedisService) {}

  async getOrLoad(load: () => Promise<DashboardResponse>): Promise<DashboardResponse> {
    let version: string;
    try {
      const [current, cached] = await this.redis.client.mget(this.generation, this.key);
      version = current ?? '0';
      if (cached) {
        const data = JSON.parse(cached);
        const values = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map(s => data?.byStatus?.[s]);
        if ([...values, data?.unassigned].every(n => Number.isSafeInteger(n) && n >= 0)) return data;
      }
    } catch {
      this.log.warn('Dashboard cache read unavailable. Reading database.');
      return load();
    }
    // Keep the database read outside the Redis error handler. A failed query must propagate.
    const counts = await load();
    try {
      // An update committed during the query must prevent this old snapshot from being cached.
      await this.redis.client.eval(storeIfCurrent, 2, this.generation, this.key, version, JSON.stringify(counts), ttl);
    } catch {
      this.log.warn('Dashboard cache write unavailable.');
    }
    return counts;
  }

  async invalidate() {
    try {
      const result = await this.redis.client.multi().incr(this.generation).del(this.key).exec();
      if (!result || result.some(([error]) => error)) throw new Error('Invalidation failed');
    } catch {
      // The ticket is committed. Leave its response and assignment notification intact.
      this.log.warn('Dashboard cache invalidation failed. Existing counts expire within 60 seconds.');
    }
  }
}
