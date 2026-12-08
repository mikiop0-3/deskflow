import { Module } from '@nestjs/common';
import { createNotificationQueue, NOTIFICATION_QUEUE } from './notification.queue';
import { NotificationsService } from './notifications.service';
@Module({ providers: [{ provide: NOTIFICATION_QUEUE, useFactory: createNotificationQueue }, NotificationsService], exports: [NotificationsService] })
export class NotificationsModule {}
