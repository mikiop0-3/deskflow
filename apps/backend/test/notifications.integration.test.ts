import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, connect, Socket } from 'node:net';
import { once } from 'node:events';
import { test } from 'node:test';
import { Job } from 'bullmq';
import { AssignmentEmail, assignmentJobId } from '../src/notifications/assignment-email';
import { queueConfig, smtpConfig } from '../src/notifications/notification.config';
import { createNotificationQueue } from '../src/notifications/notification.queue';
import { NotificationsService } from '../src/notifications/notifications.service';
import { createEmailWorker } from '../src/notifications/email.processor';

async function waitFor(job: Job, state: string) {
  for (let i = 0; i < 200; i++) {
    if (await job.getState() === state) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`Job did not reach ${state}`);
}
test('real Redis worker and SMTP: delivery, deduplication, three retries and recovery', { timeout: 90000 }, async t => {
  const config = { ...queueConfig(), prefix: `deskflow_mail_test_${randomUUID().replaceAll('-', '')}`, backoff: 100, concurrency: 1 };
  const smtp = smtpConfig();
  let available = true;
  const sockets = new Set<Socket>();
  const proxy = createServer(client => {
    sockets.add(client); client.on('close', () => sockets.delete(client)); client.on('error', () => {});
    if (!available) { client.destroy(); return; }
    const target = connect(smtp.port, smtp.host);
    sockets.add(target); target.on('close', () => sockets.delete(target));
    target.on('error', () => client.destroy()); client.on('close', () => target.destroy());
    client.pipe(target).pipe(client);
  });
  proxy.listen(0, '127.0.0.1'); await once(proxy, 'listening');
  const port = (proxy.address() as { port: number }).port;
  const queue = createNotificationQueue(config);
  const notifications = new NotificationsService(queue);
  const consumer = createEmailWorker(config, { ...smtp, host: '127.0.0.1', port, timeout: 1000 });
  consumer.worker.on('error', () => {});
  const data = (): AssignmentEmail => ({ version: 1, historyId: randomUUID(), ticketId: randomUUID(), title: 'Automated notification verification',
    recipient: { id: randomUUID(), name: 'Verification Agent', email: 'verification@example.test' }, actor: { id: randomUUID(), name: 'Verification Admin' } });
  try {
    await queue.waitUntilReady(); await consumer.worker.waitUntilReady();
    await t.test('processes a real SMTP email and deduplicates the same assignment event', async () => {
      const event = data(); assert.equal(await notifications.assigned(event), true);
      const job = (await queue.getJob(assignmentJobId(event.historyId)))!;
      await waitFor(job, 'completed');
      assert.equal(await notifications.assigned(event), true);
      const stored = (await queue.getJob(job.id!))!;
      assert.equal(stored.attemptsMade, 1); assert.ok(stored.returnvalue.messageId.includes(event.historyId));
      assert.equal(await queue.getCompletedCount(), 1);
    });
    await t.test('temporary SMTP outage retries then recovers automatically', async () => {
      available = false; const event = data();
      const recover = (job?: Job) => { if (job?.id === assignmentJobId(event.historyId)) available = true; };
      consumer.worker.on('failed', recover);
      try {
        await notifications.assigned(event); const job = (await queue.getJob(assignmentJobId(event.historyId)))!;
        await waitFor(job, 'completed');
        assert.equal((await queue.getJob(job.id!))!.attemptsMade, 2);
      } finally { consumer.worker.off('failed', recover); }
    });
    await t.test('persistent SMTP failure exhausts initial attempt plus exactly three retries; failed job can be retried', async () => {
      available = false; const event = data();
      await notifications.assigned(event); const job = (await queue.getJob(assignmentJobId(event.historyId)))!;
      await waitFor(job, 'failed');
      const failed = (await queue.getJob(job.id!))!;
      assert.equal(failed.attemptsMade, 4); assert.equal(failed.opts.attempts, 4);
      assert.deepEqual(failed.opts.backoff, { type: 'exponential', delay: 100 });
      assert.equal(failed.failedReason, 'SMTP delivery failed.');
      available = true;
      await failed.retry('failed', { resetAttemptsMade: true, resetAttemptsStarted: true });
      await waitFor(failed, 'completed'); assert.equal((await queue.getJob(job.id!))!.attemptsMade, 1);
    });
    await t.test('malformed jobs fail without SMTP delivery or pointless retries', async () => {
      const job = await queue.add('ticket-assigned', { password: 'invalid-payload' } as unknown as AssignmentEmail);
      await waitFor(job, 'failed'); const stored = (await queue.getJob(job.id!))!;
      assert.equal(stored.attemptsMade, 1); assert.equal(stored.failedReason, 'Invalid assignment email job.');
    });
  } finally {
    await consumer.close();
    // This queue prefix was generated by this test, never the production prefix.
    await queue.obliterate({ force: true }); await notifications.onModuleDestroy();
    for (const socket of sockets) socket.destroy();
    await new Promise<void>(resolve => proxy.close(() => resolve()));
  }
});
