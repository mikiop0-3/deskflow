// Pipe into the Compose migrate image with DEMO_TICKET_ID set to browser evidence.
const assert = require('node:assert/strict');
const { PrismaPg } = require('/app/node_modules/@prisma/adapter-pg');
const { PrismaClient } = require('/app/apps/backend/dist-tools/src/generated/prisma/client');
const { createNotificationQueue } = require('/app/apps/backend/dist/notifications/notification.queue');
const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const queue = createNotificationQueue(); queue.on('error', () => {});
(async () => {
  try {
    assert.match(process.env.DEMO_TICKET_ID ?? '', /^[0-9a-f-]{36}$/);
    const ticket = await database.ticket.findUniqueOrThrow({ where: { id: process.env.DEMO_TICKET_ID },
      include: { history: { orderBy: { createdAt: 'asc' } }, comments: { orderBy: { createdAt: 'asc' } } } });
    assert.equal(ticket.status, 'RESOLVED'); assert.ok(ticket.assigneeId);
    assert.deepEqual(ticket.history.map(h => [h.field,h.oldValue,h.newValue]), [
      ['assigneeId',null,ticket.assigneeId], ['status','OPEN','IN_PROGRESS'], ['status','IN_PROGRESS','RESOLVED']]);
    assert.ok(ticket.history.every(h => h.actorId === ticket.assigneeId && h.createdAt));
    assert.deepEqual(ticket.comments.map(c => c.authorId), [ticket.createdById,ticket.assigneeId]);
    const job = await queue.getJob(`assignment-${ticket.history[0].id}`);
    assert.ok(job); assert.equal(await job.getState(), 'completed'); assert.equal(job.attemptsMade, 1);
    const byStatus = await database.ticket.groupBy({ by: ['status'], _count: true });
    const unassigned = await database.ticket.count({ where: { assigneeId: null } });
    console.log(JSON.stringify({ticketId:ticket.id,status:ticket.status,historyRows:3,comments:2,
      assignmentJob:job.id,jobState:'completed',attemptsMade:job.attemptsMade,byStatus,unassigned}));
  } finally { await queue.close(); await database.$disconnect(); }
})().catch(() => { console.error('Demo database verification failed; row contents withheld.'); process.exitCode=1; });
