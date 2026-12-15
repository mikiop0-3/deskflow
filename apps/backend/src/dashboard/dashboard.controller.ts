import { DashboardResponse } from '../common/responses';
import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags, ApiResponse } from '@nestjs/swagger';
import { ApiProtected } from '../common/api';
import { Roles } from '../security/access';
import { DashboardService } from './dashboard.service';
@ApiTags('Dashboard') @ApiProtected() @Roles('AGENT', 'ADMIN') @Controller('api/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @ApiResponse({ status: 200, type: DashboardResponse })
  @Get() @ApiOperation({ summary: 'Counts by status and all unassigned tickets (AGENT/ADMIN)',
    description: 'Redis caches the counts for 60 seconds. Successful ticket writes invalidate the cache.' })
  counts() { return this.dashboard.counts(); }
}
