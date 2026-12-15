import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TicketsService } from './tickets.service';
import { TicketsController, CategoriesController } from './tickets.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { DashboardModule } from '../dashboard/dashboard.module';
@Module({ imports: [PrismaModule, NotificationsModule, DashboardModule], providers: [TicketsService], controllers: [TicketsController, CategoriesController], exports: [TicketsService] })
export class TicketsModule {}
