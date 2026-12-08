import 'reflect-metadata';
import { isUUID } from 'class-validator';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { createNotificationQueue } from '../src/notifications/notification.queue';
import { assignmentJobId, AssignmentEmail } from '../src/notifications/assignment-email';

async function main() {
  const id = process.argv[2];
  if (!isUUID(id) || !process.env.DATABASE_URL) throw new Error('Supply an assignment history UUID.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const queue = createNotificationQueue(); queue.on('error', () => {});
  const timer = setTimeout(() => { console.error('Replay timed out.'); process.exit(1); }, 15000); timer.unref();
  try {
    const history = await prisma.ticketHistory.findUniqueOrThrow({ where: { id }, include: {
      ticket: { select: { id: true, title: true } }, actor: { select: { id: true, name: true } },
    } });
    if (history.field !== 'assigneeId' || !history.newValue || history.newValue === history.oldValue) throw new Error('Not an assignment event.');
    const recipient = await prisma.user.findUniqueOrThrow({ where: { id: history.newValue }, select: { id: true, name: true, email: true } });
    await queue.waitUntilReady();
    const existing = await queue.getJob(assignmentJobId(id));
    if (existing) {
      const state = await existing.getState();
      if (state === 'failed') { await existing.retry('failed', { resetAttemptsMade: true, resetAttemptsStarted: true }); console.log('Failed assignment notification queued for retry.'); }
      else console.log(`Existing assignment notification retained (${state}); no duplicate queued.`);
    } else {
      const data: AssignmentEmail = { version: 1, historyId: id, ticketId: history.ticket.id, title: history.ticket.title, recipient, actor: history.actor };
      await queue.add('ticket-assigned', data, { jobId: assignmentJobId(id) });
      console.log('Assignment notification queued from committed history.');
    }
  } finally { await queue.close(); await prisma.$disconnect(); clearTimeout(timer); }
}
void main().catch(() => { console.error('Assignment replay failed; check the history ID and dependency availability.'); process.exitCode = 1; });
