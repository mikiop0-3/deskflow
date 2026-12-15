import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DashboardCache } from './dashboard.cache';
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService, private readonly cache: DashboardCache) {}
  counts() { return this.cache.getOrLoad(() => this.queryCounts()); }
  private async queryCounts() {
    const [OPEN, IN_PROGRESS, RESOLVED, CLOSED, unassigned] = await this.prisma.$transaction([
      this.prisma.ticket.count({ where: { status: 'OPEN' } }),
      this.prisma.ticket.count({ where: { status: 'IN_PROGRESS' } }),
      this.prisma.ticket.count({ where: { status: 'RESOLVED' } }),
      this.prisma.ticket.count({ where: { status: 'CLOSED' } }),
      this.prisma.ticket.count({ where: { assigneeId: null } }),
    ], { isolationLevel: 'RepeatableRead' });
    return { byStatus: { OPEN, IN_PROGRESS, RESOLVED, CLOSED }, unassigned };
  }
}
