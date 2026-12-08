import { Controller, Get, Header } from '@nestjs/common';
import { HealthService } from './health.service';
import { Public } from '../security/access';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

@Public() @ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Public API and PostgreSQL readiness' })
  @ApiResponse({ status: 200, description: 'API and database up.' })
  @ApiResponse({ status: 503, description: 'Database unavailable; sanitized health response.' })
  @Header('Cache-Control', 'no-store')
  check() {
    return this.health.check();
  }
}
