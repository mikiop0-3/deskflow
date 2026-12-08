import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { AssignmentEmail, assignmentJobId } from './assignment-email';
import { NOTIFICATION_QUEUE } from './notification.queue';

@Injectable()
export class NotificationsService implements OnModuleDestroy {
  private readonly logger = new Logger('Notifications');
  constructor(@Inject(NOTIFICATION_QUEUE) private readonly queue: Queue<AssignmentEmail>) {
    queue.on('error', () => this.logger.error('Notification queue connection unavailable.'));
  }
  async assigned(data: AssignmentEmail): Promise<boolean> {
    try {
      // Bounded readiness check: never wait indefinitely during Redis reconnection.
      const connection = this.queue.getBackend().connection;
      if (connection.status !== 'ready') throw new Error('Queue unavailable.');
      const client = await connection.client;
      if (client.status !== 'ready') throw new Error('Queue unavailable.');
      await this.queue.add('ticket-assigned', data, { jobId: assignmentJobId(data.historyId) });
      this.logger.log(JSON.stringify({ event: 'assignment_email_queued', historyId: data.historyId }));
      return true;
    } catch {
      // The DB has already committed. Never imply that the assignment rolled back.
      this.logger.error(JSON.stringify({ event: 'assignment_email_enqueue_failed', historyId: data.historyId }));
      return false;
    }
  }
  async onModuleDestroy() { await this.queue.close(); }
}
