import { Queue } from 'bullmq';
import { queueConfig } from './notification.config';
import { AssignmentEmail } from './assignment-email';

export const NOTIFICATION_QUEUE = Symbol('NOTIFICATION_QUEUE');
export function createNotificationQueue(config = queueConfig()) {
  return new Queue<AssignmentEmail>(config.name, {
    prefix: config.prefix,
    connection: { host: config.host, port: config.port, maxRetriesPerRequest: 1,
      enableOfflineQueue: false, connectTimeout: 2000, commandTimeout: 2000 },
    defaultJobOptions: {
      // BullMQ counts the initial attempt: 1 initial + 3 retries.
      attempts: 4, backoff: { type: 'exponential', delay: config.backoff },
      removeOnComplete: { age: 7 * 24 * 3600, count: 1000 }, removeOnFail: false,
    },
  });
}
