// Read-only check, piped into the existing Compose migrate image. No secrets printed.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { compare, getRounds } = require('/app/node_modules/bcryptjs');
const { PrismaPg } = require('/app/node_modules/@prisma/adapter-pg');
const { PrismaClient } = require('/app/apps/backend/dist-tools/src/generated/prisma/client');
const { readSeedAccounts, CATEGORY_NAMES, BCRYPT_ROUNDS } = require('/app/apps/backend/dist-tools/prisma/seed-data');
const { createNotificationQueue } = require('/app/apps/backend/dist/notifications/notification.queue');
const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const queue = createNotificationQueue();
queue.on('error', () => {});
(async () => {
  try {
    const users = await database.user.findMany({ orderBy: { id: 'asc' } });
    const categories = await database.category.findMany({ orderBy: { name: 'asc' } });
    const tickets = await database.ticket.findMany({ orderBy: { id: 'asc' } });
    const comments = await database.comment.findMany({ orderBy: { id: 'asc' } });
    const history = await database.ticketHistory.findMany({ orderBy: { id: 'asc' } });
    const migrations = await database.$queryRaw`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY migration_name`;
    assert.deepEqual(categories.map(c => c.name), [...CATEGORY_NAMES].sort());
    for (const account of readSeedAccounts(process.env)) {
      const user = users.find(u => u.email === account.email);
      assert.ok(user);
      assert.equal(user.role, account.role);
      assert.equal(await compare(account.password, user.passwordHash), true);
      assert.equal(getRounds(user.passwordHash), BCRYPT_ROUNDS);
    }
    await queue.waitUntilReady();
    const jobs = (await queue.getJobs(['completed', 'failed', 'waiting', 'delayed', 'active']))
      .map(job => ({ id: job.id, attemptsMade: job.attemptsMade, finishedOn: job.finishedOn ?? null }))
      .sort((a, b) => a.id.localeCompare(b.id));
    const digest = createHash('sha256').update(JSON.stringify({ users, categories, tickets, comments, history, migrations, jobs })).digest('hex');
    console.log(JSON.stringify({ counts: { users: users.length, categories: categories.length,
      tickets: tickets.length, comments: comments.length, history: history.length, migrations: migrations.length,
      notificationJobs: jobs.length }, seedHashesVerified: true, digest }));
  } finally { await queue.close(); await database.$disconnect(); }
})().catch(() => { console.error('Runtime verification failed; credentials and hashes withheld.'); process.exitCode = 1; });
