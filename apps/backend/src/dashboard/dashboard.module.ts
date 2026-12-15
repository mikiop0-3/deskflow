import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { DashboardCache } from './dashboard.cache';
@Module({ imports: [PrismaModule], controllers: [DashboardController],
  providers: [DashboardService, DashboardCache], exports: [DashboardCache] })
export class DashboardModule {}
