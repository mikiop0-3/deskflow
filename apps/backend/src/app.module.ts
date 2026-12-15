import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { AttachmentsModule } from './attachments/attachments.module';
import { UsersModule } from './users/users.module';
import { TicketsModule } from './tickets/tickets.module';
import { CommentsModule } from './comments/comments.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { SecurityModule } from './security/security.module';
import { JwtAuthGuard, RolesGuard } from './security/guards';

@Module({ imports: [HealthModule, SecurityModule, AuthModule, UsersModule, TicketsModule, CommentsModule, DashboardModule, AttachmentsModule],
  providers: [{ provide: APP_GUARD, useExisting: JwtAuthGuard }, { provide: APP_GUARD, useExisting: RolesGuard }] })
export class AppModule {}
