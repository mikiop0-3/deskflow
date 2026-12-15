import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { compare, getRounds } from 'bcryptjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Role, Priority, TicketStatus } from '../src/generated/prisma/client';
import { BCRYPT_ROUNDS, CATEGORY_NAMES, readSeedAccounts, seedDatabase, SeedConflictError } from '../prisma/seed-data';

function isPrismaCode(code: string) {
  return (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function isPostgresCode(code: string) {
  return (error: unknown) => isPrismaCode('P2010')(error) &&
    (error as { meta?: { driverAdapterError?: { cause?: { originalCode?: string } } } })
      .meta?.driverAdapterError?.cause?.originalCode === code;
}

test('real PostgreSQL migrations, seed and relational constraints', { timeout: 120_000 }, async (t) => {
  assert.ok(process.env.DATABASE_URL, 'Run via npm run test:database with the migrate service environment.');
  const admin = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const databaseName = `deskflow_verify_${randomBytes(12).toString('hex')}`;
  assert.match(databaseName, /^deskflow_verify_[a-f0-9]{24}$/);
  const testUrl = new URL(process.env.DATABASE_URL);
  testUrl.pathname = `/${databaseName}`;
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testUrl.toString() }) });
  let created = false;
  try {
    // The identifier is generated here, never taken from environment/user input.
    await admin.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`);
    created = true;
    const migrate = () => execFileSync(process.execPath,
      [resolve('../../node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
      { env: { ...process.env, DATABASE_URL: testUrl.toString() }, encoding: 'utf8', timeout: 30_000 });

    await t.test('deploys the committed migration on an empty DB and safely deploys again', async () => {
      console.log(migrate());
      console.log(migrate());
      const rows = await prisma.$queryRaw<Array<{ migration_name: string; applied_steps_count: number }>>`
        SELECT migration_name, applied_steps_count FROM "_prisma_migrations"
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`;
      assert.deepEqual(rows, [
        { migration_name: '20261207000000_initial_schema', applied_steps_count: 1 },
        { migration_name: '20261214000000_ticket_attachments', applied_steps_count: 1 },
      ]);
      assert.deepEqual(await prisma.$queryRaw`SELECT 1 AS connected`, [{ connected: 1 }]);
    });

    const credentials = Object.fromEntries(['ADMIN', 'AGENT', 'EMPLOYEE'].flatMap((role) => [
      [`SEED_${role}_EMAIL`, `${role.toLowerCase()}@example.test`],
      [`SEED_${role}_PASSWORD`, randomBytes(24).toString('hex')],
    ]));
    const accounts = readSeedAccounts(credentials);

    await t.test('seeds exactly three roles and four fixed categories with verifiable bcrypt hashes', async () => {
      await seedDatabase(prisma, accounts);
      assert.equal(await prisma.user.count(), 3);
      assert.deepEqual((await prisma.category.findMany()).map((c) => c.name).sort(), [...CATEGORY_NAMES].sort());
      for (const account of accounts) {
        const user = await prisma.user.findUniqueOrThrow({ where: { email: account.email } });
        assert.equal(user.role, account.role);
        assert.notEqual(user.passwordHash, account.password);
        assert.equal(getRounds(user.passwordHash), BCRYPT_ROUNDS);
        assert.equal(await compare(account.password, user.passwordHash), true);
      }
    });

    await t.test('repeated/concurrent seeds preserve IDs, hashes, roles and timestamps', async () => {
      const beforeUsers = await prisma.user.findMany({ orderBy: { email: 'asc' } });
      const beforeCategories = await prisma.category.findMany({ orderBy: { name: 'asc' } });
      await Promise.all([seedDatabase(prisma, accounts), seedDatabase(prisma, accounts)]);
      // New environment passwords do not reset existing accounts at startup.
      await seedDatabase(prisma, accounts.map((a) => ({ ...a, password: randomBytes(24).toString('hex') })));
      assert.deepEqual(await prisma.user.findMany({ orderBy: { email: 'asc' } }), beforeUsers);
      assert.deepEqual(await prisma.category.findMany({ orderBy: { name: 'asc' } }), beforeCategories);
    });

    await t.test('seed refuses privilege changes and rolls back the whole seed transaction', async () => {
      await prisma.category.delete({ where: { name: 'Access' } });
      const conflicting = accounts.map((a) => a.role === Role.ADMIN ? { ...a, role: Role.EMPLOYEE } : a);
      await assert.rejects(seedDatabase(prisma, conflicting), SeedConflictError);
      assert.equal(await prisma.category.count(), 3); // attempted category reinsert was rolled back
      assert.equal((await prisma.user.findUniqueOrThrow({ where: { email: accounts[0].email } })).role, Role.ADMIN);
      await seedDatabase(prisma, accounts);
    });

    const employee = await prisma.user.findUniqueOrThrow({ where: { email: accounts[2].email } });
    const agent = await prisma.user.findUniqueOrThrow({ where: { email: accounts[1].email } });
    const administrator = await prisma.user.findUniqueOrThrow({ where: { email: accounts[0].email } });
    const category = await prisma.category.findUniqueOrThrow({ where: { name: 'Hardware' } });
    const ticketInput = { title: 'Database verification', description: 'Isolated test fixture', categoryId: category.id, createdById: employee.id };
    const ticket = await prisma.ticket.create({ data: ticketInput });

    await t.test('database defaults produce UUIDs, EMPLOYEE users and OPEN/MEDIUM unassigned tickets', async () => {
      const users = await prisma.$queryRaw<Array<{ id: string; role: Role; createdAt: Date; updatedAt: Date }>>`
        INSERT INTO "User" (name, email, "passwordHash")
        VALUES ('Default test', 'default@example.test', ${employee.passwordHash})
        RETURNING id, role, "createdAt", "updatedAt"`;
      assert.equal(users[0].role, Role.EMPLOYEE);
      assert.match(users[0].id, /^[a-f0-9-]{36}$/);
      assert.ok(users[0].createdAt instanceof Date && users[0].updatedAt instanceof Date);
      assert.equal(ticket.status, TicketStatus.OPEN);
      assert.equal(ticket.priority, Priority.MEDIUM);
      assert.equal(ticket.assigneeId, null);
      assert.ok(ticket.createdAt instanceof Date && ticket.updatedAt instanceof Date);
    });

    await t.test('loads all creator/assignee/category/comment/actor relationships and timestamps', async () => {
      const assigned = await prisma.ticket.update({ where: { id: ticket.id }, data: { assigneeId: agent.id } });
      assert.ok(assigned.updatedAt.getTime() >= ticket.updatedAt.getTime());
      await prisma.comment.create({ data: { ticketId: ticket.id, authorId: employee.id, body: 'Test comment' } });
      await prisma.ticketHistory.create({ data: { ticketId: ticket.id, actorId: administrator.id, field: 'assigneeId', oldValue: null, newValue: agent.id } });
      const full = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: {
        createdBy: true, assignee: true, category: true,
        comments: { include: { author: true } }, history: { include: { actor: true } },
      } });
      assert.equal(full.createdBy.id, employee.id);
      assert.equal(full.assignee?.role, Role.AGENT);
      assert.equal(full.category.id, category.id);
      assert.equal(full.comments[0].author.id, employee.id);
      assert.equal(full.history[0].actor.id, administrator.id);
      assert.equal(full.history[0].oldValue, null);
    });

    await t.test('rejects duplicate emails/category names, invalid enums and null required fields', async () => {
      await assert.rejects(prisma.user.create({ data: { name: 'Duplicate', email: employee.email, passwordHash: employee.passwordHash } }), isPrismaCode('P2002'));
      await assert.rejects(prisma.category.create({ data: { name: category.name } }), isPrismaCode('P2002'));
      const invalidEnum = isPostgresCode('22P02');
      await assert.rejects(prisma.$executeRaw`UPDATE "User" SET role = 'OWNER'::"Role" WHERE id = ${employee.id}::uuid`, invalidEnum);
      await assert.rejects(prisma.$executeRaw`UPDATE "Ticket" SET status = 'DELETED'::"TicketStatus" WHERE id = ${ticket.id}::uuid`, invalidEnum);
      await assert.rejects(prisma.$executeRaw`UPDATE "Ticket" SET priority = 'BLOCKER'::"Priority" WHERE id = ${ticket.id}::uuid`, invalidEnum);
      await assert.rejects(prisma.$executeRaw`UPDATE "Ticket" SET title = NULL WHERE id = ${ticket.id}::uuid`,
        isPostgresCode('23502'));
    });

    await t.test('attachment metadata belongs to one ticket and uploader, with size and type checks', async () => {
      const data = { ticketId: ticket.id, uploadedById: employee.id, filename: 'test.png', contentType: 'image/png', sizeBytes: 50 };
      const row = await prisma.attachment.create({ data, include: { ticket: true, uploadedBy: true } });
      assert.equal(row.ticket.id, ticket.id);
      assert.equal(row.uploadedBy.id, employee.id);
      await assert.rejects(prisma.attachment.create({ data: { ...data, sizeBytes: 5242881 } }), /Attachment_sizeBytes_check/);
      await assert.rejects(prisma.attachment.create({ data: { ...data, contentType: 'text/html' } }), /Attachment_contentType_check/);
      await assert.rejects(prisma.attachment.create({ data: { ...data, ticketId: randomUUID() } }), isPrismaCode('P2003'));
      await assert.rejects(prisma.attachment.create({ data: { ...data, uploadedById: randomUUID() } }), isPrismaCode('P2003'));
    });

    await t.test('all seven original foreign keys reject orphan references', async () => {
      const missing = randomUUID();
      for (const field of ['categoryId', 'createdById', 'assigneeId']) {
        await assert.rejects(prisma.ticket.create({ data: { ...ticketInput, [field]: missing } }), isPrismaCode('P2003'));
      }
      for (const data of [
        { ticketId: missing, authorId: employee.id, body: 'Orphan' },
        { ticketId: ticket.id, authorId: missing, body: 'Orphan' },
      ]) await assert.rejects(prisma.comment.create({ data }), isPrismaCode('P2003'));
      for (const data of [
        { ticketId: missing, actorId: administrator.id, field: 'status' },
        { ticketId: ticket.id, actorId: missing, field: 'status' },
      ]) await assert.rejects(prisma.ticketHistory.create({ data }), isPrismaCode('P2003'));
    });

    await t.test('restricts destructive deletes and has the required indexes and FK actions', async () => {
      for (const id of [employee.id, agent.id, administrator.id]) {
        await assert.rejects(prisma.user.delete({ where: { id } }), isPrismaCode('P2003'));
      }
      await assert.rejects(prisma.category.delete({ where: { id: category.id } }), isPrismaCode('P2003'));
      await assert.rejects(prisma.ticket.delete({ where: { id: ticket.id } }), isPrismaCode('P2003'));
      const keys = await prisma.$queryRaw<Array<{ confdeltype: string; confupdtype: string }>>`
        SELECT confdeltype::text, confupdtype::text FROM pg_constraint
        WHERE contype = 'f' AND connamespace = 'public'::regnamespace`;
      assert.equal(keys.length, 9);
      for (const key of keys) assert.deepEqual(key, { confdeltype: 'r', confupdtype: 'c' });
      const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`;
      for (const name of ['User_email_key', 'Category_name_key', 'Ticket_status_idx', 'Ticket_priority_idx',
        'Ticket_assigneeId_idx', 'Ticket_createdAt_idx', 'Ticket_createdById_createdAt_idx', 'Ticket_categoryId_idx',
        'Comment_ticketId_createdAt_idx', 'Comment_authorId_idx', 'TicketHistory_ticketId_createdAt_idx', 'TicketHistory_actorId_idx',
        'Attachment_ticketId_createdAt_idx', 'Attachment_uploadedById_idx']) {
        assert.ok(indexes.some((index) => index.indexname === name), `Missing index ${name}`);
      }
    });
  } finally {
    await prisma.$disconnect();
    try {
      if (created) await admin.$executeRawUnsafe(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
    } finally {
      await admin.$disconnect();
    }
  }
});
