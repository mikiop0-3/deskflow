import 'reflect-metadata';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Queue } from 'bullmq';
import { NOTIFICATION_QUEUE } from '../src/notifications/notification.queue';
import { JwtService } from '@nestjs/jwt';
import { PrismaPg } from '@prisma/adapter-pg';
import Redis from 'ioredis';
import { PrismaClient } from '../src/generated/prisma/client';
import { AppModule } from '../src/app.module';
import { configureHttp } from '../src/common/http';
import { RedisService } from '../src/security/redis.service';
import { DashboardCache } from '../src/dashboard/dashboard.cache';
import { ObjectStorage } from '../src/attachments/object-storage.service';
import { maxBytes } from '../src/attachments/screenshot';
import sharp from 'sharp';
import { seedDatabase, readSeedAccounts } from '../prisma/seed-data';

test('core API over real HTTP with isolated PostgreSQL database and Redis namespace', { timeout: 180000 }, async t => {
  assert.ok(process.env.DATABASE_URL, 'Run npm run test:e2e from the repository root (Docker).');
  const originalUrl = process.env.DATABASE_URL;
  const admin = new PrismaClient({ adapter: new PrismaPg({ connectionString: originalUrl }) });
  const name = `deskflow_api_${randomBytes(12).toString('hex')}`;
  assert.match(name, /^deskflow_api_[a-f0-9]{24}$/);
  const url = new URL(originalUrl); url.pathname = `/${name}`;
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }) });
  const prefix = `${name}:`;
  const redis = new Redis({ host: process.env.REDIS_HOST ?? 'redis', port: 6379 });
  const password = randomBytes(24).toString('hex');
  const accounts = readSeedAccounts(Object.fromEntries(['ADMIN', 'AGENT', 'EMPLOYEE'].flatMap(role => [
    [`SEED_${role}_EMAIL`, `${role.toLowerCase()}@example.test`],
    [`SEED_${role}_PASSWORD`, role === 'EMPLOYEE' ? password : randomBytes(24).toString('hex')],
  ])));
  let app: INestApplication | undefined;
  let created = false;
  let notificationQueue: Queue | undefined;
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`); created = true;
    execFileSync(process.execPath, [resolve('../../node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
      { env: { ...process.env, DATABASE_URL: url.toString() }, timeout: 30000, stdio: 'pipe' });
    await seedDatabase(prisma, accounts);
    process.env.DATABASE_URL = url.toString();
    process.env.JWT_SECRET = randomBytes(48).toString('hex');
    process.env.REDIS_KEY_PREFIX = prefix;
    process.env.NOTIFICATION_QUEUE_PREFIX = name;
    process.env.FRONTEND_URL = 'http://localhost:3000';
    app = await NestFactory.create(AppModule, { logger: false });
    notificationQueue = app.get<Queue>(NOTIFICATION_QUEUE);
    await notificationQueue.waitUntilReady();
    configureHttp(app); await app.listen(0, '0.0.0.0');
    const base = (await app.getUrl()).replace('[::1]', '127.0.0.1').replace('0.0.0.0', '127.0.0.1');
    async function call(method: string, path: string, token?: string, body?: unknown) {
      const response = await fetch(`${base}${path}`, { method, headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      }, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await response.text();
      assert.ok(!text.includes('passwordHash'));
      assert.ok(!text.includes(password));
      return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
    }
    const tokens: Record<string, string> = {};
    const cache = app.get(DashboardCache);
    const key = prefix + 'dashboard:counts';
    const counts = () => call('GET', '/api/dashboard', tokens.AGENT);
    const users = Object.fromEntries((await prisma.user.findMany()).map(u => [u.role, u]));
    const category = (await prisma.category.findFirstOrThrow()).id;
    let first = ''; let second = ''; let otherId = '';
    await t.test('login uses seeded hashes, rejects wrong credentials, and returns expiring Bearer token', async () => {
      for (const account of accounts) {
        const result = await call('POST', '/api/auth/login', undefined, { email: account.email.toUpperCase(), password: account.password });
        assert.equal(result.status, 200); assert.equal(result.body.tokenType, 'Bearer'); assert.equal(result.body.expiresIn, 900);
        tokens[account.role] = result.body.accessToken;
      }
      const wrong = await call('POST', '/api/auth/login', undefined, { email: 'employee@example.test', password: randomBytes(24).toString('hex') });
      const missing = await call('POST', '/api/auth/login', undefined, { email: 'missing@example.test', password });
      assert.equal(wrong.status, 401); assert.equal(missing.status, 401); assert.equal(wrong.body.message, missing.body.message);
      assert.equal((await call('GET', '/api/users/me')).status, 401);
      const me = await call('GET', '/api/auth/me', tokens.EMPLOYEE);
      assert.equal(me.body.id, users.EMPLOYEE.id); assert.equal(me.headers.get('x-content-type-options'), 'nosniff');
    });
    await t.test('registration rejects privileged fields, normalizes email, and safely rejects duplicates', async () => {
      const short = 'Z' + randomBytes(2).toString('hex').slice(0, 3) + '3#';
      const data = { name: 'Other Employee', email: ' Other@Example.Test ', password: short };
      for (const invalid of [short.slice(1), short.toLowerCase()]) {
        assert.equal((await call('POST', '/api/auth/register', undefined, { ...data, password: invalid })).status, 400);
      }
      assert.equal((await call('POST', '/api/auth/register', undefined, { ...data, role: 'ADMIN' })).status, 400);
      const registered = await call('POST', '/api/auth/register', undefined, data);
      assert.equal(registered.status, 201); assert.equal(registered.body.role, 'EMPLOYEE'); assert.equal(registered.body.email, 'other@example.test');
      otherId = registered.body.id;
      assert.equal((await call('POST', '/api/auth/register', undefined, data)).status, 409);
      const login = await call('POST', '/api/auth/login', undefined, { email: 'other@example.test', password: short });
      assert.equal(login.status, 200);
      tokens.OTHER = login.body.accessToken;
    });
    await t.test('dashboard caches a shared support snapshot for 60 seconds and prevents stale fills', async () => {
      const initial = await counts();
      assert.equal(initial.status, 200);
      assert.equal(initial.body.byStatus.OPEN, 0);
      const ttl = await redis.pttl(key);
      assert.ok(ttl > 55000 && ttl <= 60000);
      assert.deepEqual(await cache.getOrLoad(async () => assert.fail('Missed cache hit')), initial.body);
      assert.deepEqual((await call('GET', '/api/dashboard', tokens.ADMIN)).body, initial.body);
      assert.equal((await call('GET', '/api/dashboard', tokens.EMPLOYEE)).status, 403);
      await redis.pexpire(key, 1);
      await new Promise(resolve => setTimeout(resolve, 20));
      assert.equal(await redis.exists(key), 0);
      await cache.getOrLoad(async () => {
        await cache.invalidate();
        return initial.body;
      });
      assert.equal(await redis.exists(key), 0, 'a stale fill must not repopulate the cache');
      await counts();
      assert.equal(await redis.exists(key), 1);
    });
    await t.test('ticket creation validates category and identity fields; defaults and creator are enforced', async () => {
      const data = { title: 'VPN inaccessible', description: 'Cannot connect to company VPN.', categoryId: category };
      assert.equal((await call('POST', '/api/tickets', tokens.EMPLOYEE, { ...data, createdById: otherId })).status, 400);
      assert.equal((await call('POST', '/api/tickets', tokens.EMPLOYEE, { ...data, status: 'CLOSED' })).status, 400);
      assert.equal((await call('POST', '/api/tickets', tokens.EMPLOYEE, { ...data, categoryId: randomUUID() })).status, 400);
      const result = await call('POST', '/api/tickets', tokens.EMPLOYEE, data);
      assert.equal(await redis.exists(key), 0);
      assert.equal((await counts()).body.unassigned, 1);
      assert.equal(result.status, 201); first = result.body.id;
      assert.equal(result.body.createdById, users.EMPLOYEE.id); assert.equal(result.body.status, 'OPEN'); assert.equal(result.body.priority, 'MEDIUM');
      second = (await call('POST', '/api/tickets', tokens.OTHER, { ...data, priority: 'URGENT' })).body.id;
      assert.equal(await redis.exists(key), 0);
      assert.equal((await counts()).body.byStatus.OPEN, 2);
    });
    await t.test('private MinIO screenshot upload, listing, byte-exact download and isolation', async () => {
      const path = '/api/tickets/' + first + '/attachments';
      const otherPath = '/api/tickets/' + second + '/attachments';
      const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#115588' } }).png().toBuffer();
      const upload = (token: string, bytes: Buffer, name = 'screen.png', type = 'image/png', spoof = false) => {
        const form = new FormData();
        form.append('file', new Blob([new Uint8Array(bytes)], { type }), name);
        if (spoof) form.append('uploadedById', users.ADMIN.id);
        return fetch(base + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form });
      };
      assert.equal((await call('GET', path)).status, 401);
      assert.equal((await upload(tokens.OTHER, image)).status, 404);
      assert.equal((await upload(tokens.EMPLOYEE, image, 'bad.jpg', 'image/jpeg')).status, 415);
      assert.equal((await upload(tokens.EMPLOYEE, image.subarray(0, 16))).status, 400);
      assert.equal((await upload(tokens.EMPLOYEE, Buffer.alloc(maxBytes + 1))).status, 413);
      assert.equal((await upload(tokens.EMPLOYEE, image, 'screen.png', 'image/png', true)).status, 400);
      assert.equal(await prisma.attachment.count(), 0);
      const response = await upload(tokens.EMPLOYEE, image);
      assert.equal(response.status, 201);
      const item = await response.json() as { id: string; uploadedById: string; filename: string };
      try {
        assert.equal(item.uploadedById, users.EMPLOYEE.id);
        assert.equal(item.filename, 'screen.png');
        const listed = await call('GET', path, tokens.AGENT);
        assert.deepEqual(listed.body.items, [item]);
        assert.equal((await call('GET', path, tokens.OTHER)).status, 404);
        assert.equal((await call('GET', path + '/' + item.id, tokens.OTHER)).status, 404);
        assert.equal((await call('GET', otherPath + '/' + item.id, tokens.AGENT)).status, 404);
        for (const role of ['EMPLOYEE', 'AGENT', 'ADMIN']) {
          const file = await fetch(base + path + '/' + item.id, { headers: { Authorization: 'Bearer ' + tokens[role] } });
          assert.equal(file.status, 200);
          assert.equal(file.headers.get('content-type'), 'image/png');
          assert.match(file.headers.get('content-disposition')!, /^attachment/);
          assert.deepEqual(Buffer.from(await file.arrayBuffer()), image);
        }
        const anonymous = await fetch('http://' + process.env.MINIO_HOST + ':' + process.env.MINIO_PORT +
          '/' + process.env.MINIO_BUCKET + '/' + item.id);
        assert.equal(anonymous.status, 403);
      } finally { await app!.get(ObjectStorage).remove(item.id); }
    });
    await t.test('ownership applies to detail, list, comments and history; employees cannot mutate support fields', async () => {
      for (const suffix of ['', '/comments', '/history']) assert.equal((await call('GET', `/api/tickets/${second}${suffix}`, tokens.EMPLOYEE)).status, 404);
      assert.equal((await call('POST', `/api/tickets/${second}/comments`, tokens.EMPLOYEE, { body: 'Private?' })).status, 404);
      assert.equal((await call('PATCH', `/api/tickets/${first}`, tokens.EMPLOYEE, { priority: 'HIGH' })).status, 403);
      const list = await call('GET', '/api/tickets', tokens.EMPLOYEE); assert.equal(list.body.total, 1); assert.equal(list.body.items[0].id, first);
      assert.equal((await call('GET', `/api/tickets/${second}`, tokens.AGENT)).status, 200);
      assert.equal((await call('GET', '/api/dashboard', tokens.EMPLOYEE)).status, 403);
      assert.equal((await call('GET', '/api/users', tokens.AGENT)).status, 403);
    });
    await t.test('pagination, filters, sorting and maximum page size are enforced', async () => {
      const a = await call('GET', '/api/tickets?pageSize=1&sort=asc', tokens.AGENT);
      const b = await call('GET', '/api/tickets?pageSize=1&page=2&sort=asc', tokens.AGENT);
      assert.equal(a.body.total, 2); assert.equal(a.body.totalPages, 2); assert.notEqual(a.body.items[0].id, b.body.items[0].id);
      const descending = await call('GET', '/api/tickets?sort=desc&pageSize=1', tokens.AGENT); assert.equal(descending.body.items[0].id, b.body.items[0].id);
      assert.equal((await call('GET', '/api/tickets?priority=URGENT&status=OPEN', tokens.AGENT)).body.total, 1);
      for (const query of ['pageSize=101', 'page=0', 'sort=bogus', 'status=BOGUS', 'pageSize=1.5']) assert.equal((await call('GET', `/api/tickets?${query}`, tokens.AGENT)).status, 400);
    });
    await t.test('assignment and state transitions write actor-derived history atomically', async () => {
      assert.equal(await redis.exists(key), 1);
      assert.equal((await call('PATCH', `/api/tickets/${first}`, tokens.ADMIN, { priority: 'LOW' })).status, 200);
      assert.equal(await redis.exists(key), 0);
      await counts();
      assert.equal((await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { assigneeId: users.EMPLOYEE.id })).status, 400);
      assert.equal((await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { assigneeId: users.ADMIN.id })).status, 400);
      assert.equal((await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { status: 'CLOSED' })).status, 409);
      assert.equal((await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { status: null })).status, 400);
      assert.equal((await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { actorId: otherId })).status, 400);
      assert.equal(await prisma.ticketHistory.count(), 0);
      assert.equal(await notificationQueue!.getWaitingCount(), 0);
      assert.equal(await redis.exists(key), 1);
      const result = await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { status: 'IN_PROGRESS', assigneeId: users.AGENT.id, priority: 'HIGH' });
      assert.equal(result.status, 200);
      assert.equal(await redis.exists(key), 0);
      const current = (await counts()).body;
      assert.equal(current.unassigned, 1);
      assert.equal(current.byStatus.IN_PROGRESS, 1);
      const history = await call('GET', `/api/tickets/${first}/history`, tokens.EMPLOYEE);
      assert.equal(history.body.total, 2);
      assert.ok(history.body.items.every((row: any) => row.actorId === users.AGENT.id && row.createdAt));
      assert.deepEqual(history.body.items.map((row: any) => [row.field, row.oldValue, row.newValue]).sort(),
        [['assigneeId', null, users.AGENT.id], ['status', 'OPEN', 'IN_PROGRESS']]);
      await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { status: 'IN_PROGRESS', assigneeId: users.AGENT.id });
      assert.equal(await prisma.ticketHistory.count(), 2);
      assert.equal(await notificationQueue!.getWaitingCount(), 1);
      const [queued] = await notificationQueue!.getJobs(['waiting']);
      assert.equal(queued.data.recipient.id, users.AGENT.id);
      assert.equal(queued.id, 'assignment-' + history.body.items.find((row: any) => row.field === 'assigneeId').id);
      assert.ok(!JSON.stringify(queued.data).includes('password'));
    });
    await t.test('database failure inserting history rolls the ticket update back', async () => {
      await counts();
      await prisma.$executeRawUnsafe(`CREATE FUNCTION reject_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test audit failure'; END $$`);
      await prisma.$executeRawUnsafe(`CREATE TRIGGER reject_history BEFORE INSERT ON "TicketHistory" FOR EACH ROW EXECUTE FUNCTION reject_history()`);
      try {
        const result = await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { status: 'RESOLVED', assigneeId: null });
        assert.equal(result.status, 500); assert.equal(result.body.message, 'Internal server error.');
        assert.equal(await redis.exists(key), 1);
        const row = await prisma.ticket.findUniqueOrThrow({ where: { id: first } });
        assert.equal(await notificationQueue!.getWaitingCount(), 1);
        assert.equal(row.status, 'IN_PROGRESS'); assert.equal(row.assigneeId, users.AGENT.id); assert.equal(await prisma.ticketHistory.count(), 2);
      } finally { await prisma.$executeRawUnsafe('DROP TRIGGER reject_history ON "TicketHistory"'); await prisma.$executeRawUnsafe('DROP FUNCTION reject_history()'); }
    });
    await t.test('concurrent identical transitions yield one audit event; full flow rejects reopening', async () => {
      const results = await Promise.all([1, 2].map(() => call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { status: 'RESOLVED' })));
      assert.ok(results.every(r => r.status === 200)); assert.equal(await prisma.ticketHistory.count(), 3);
      assert.equal((await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { status: 'CLOSED', assigneeId: null })).status, 200);
      assert.equal(await prisma.ticketHistory.count(), 5);
      assert.equal(await notificationQueue!.getWaitingCount(), 1);
      assert.equal((await call('PATCH', `/api/tickets/${first}`, tokens.AGENT, { status: 'OPEN' })).status, 409);
    });
    await t.test('comments derive author and dashboard counts match persisted tickets', async () => {
      assert.equal((await call('POST', `/api/tickets/${first}/comments`, tokens.EMPLOYEE, { body: 'Update', authorId: otherId })).status, 400);
      const comment = await call('POST', `/api/tickets/${first}/comments`, tokens.EMPLOYEE, { body: 'Thank you.' });
      assert.equal(comment.status, 201); assert.equal(comment.body.author.id, users.EMPLOYEE.id); assert.ok(comment.body.createdAt);
      assert.equal((await call('GET', `/api/tickets/${first}/comments`, tokens.AGENT)).body.total, 1);
      assert.deepEqual((await call('GET', '/api/dashboard', tokens.ADMIN)).body, { byStatus: { OPEN: 1, IN_PROGRESS: 0, RESOLVED: 0, CLOSED: 1 }, unassigned: 2 });
    });
    await t.test('only Admin changes roles; existing tokens immediately use the new database role', async () => {
      assert.equal((await call('PATCH', `/api/users/${otherId}/role`, tokens.OTHER, { role: 'ADMIN' })).status, 403);
      assert.equal((await call('PATCH', `/api/users/${otherId}/role`, tokens.ADMIN, { role: 'ROOT' })).status, 400);
      assert.equal((await call('GET', '/api/users', tokens.ADMIN)).body.total, 4);
      assert.equal((await call('PATCH', `/api/users/${otherId}/role`, tokens.ADMIN, { role: 'AGENT' })).status, 200);
      assert.equal((await call('GET', '/api/dashboard', tokens.OTHER)).status, 200);
      assert.equal((await call('PATCH', `/api/users/${otherId}/role`, tokens.ADMIN, { role: 'EMPLOYEE' })).status, 200);
      assert.equal((await call('GET', '/api/dashboard', tokens.OTHER)).status, 403);
    });
    await t.test('JWT expiry/signature/claims and Redis logout revocation are enforced', async () => {
      const jwt = new JwtService();
      for (const options of [{ expiresIn: -1 }, { audience: 'wrong' }, { algorithm: 'HS384' as const }, { secret: randomBytes(48).toString('hex') }]) {
        const token = jwt.sign({}, { secret: process.env.JWT_SECRET, algorithm: 'HS256', issuer: 'deskflow', audience: 'deskflow-api', subject: users.EMPLOYEE.id, jwtid: randomUUID(), expiresIn: 900, ...options });
        assert.equal((await call('GET', '/api/users/me', token)).status, 401);
      }
      assert.equal((await call('POST', '/api/auth/logout', tokens.EMPLOYEE)).status, 204);
      assert.equal((await call('GET', '/api/users/me', tokens.EMPLOYEE)).status, 401);
      const claims = jwt.decode(tokens.EMPLOYEE); const ttl = await redis.ttl(`${prefix}revoked:${claims.jti}`);
      assert.ok(ttl > 0 && ttl <= 900);
      assert.equal((await call('GET', '/api/users/me', tokens.AGENT)).status, 200);
    });
    await t.test('Swagger documents routes and Bearer auth; CORS restricts browser origins', async () => {
      const docs = await call('GET', '/api/docs-json'); assert.equal(docs.status, 200);
      assert.ok(docs.body.paths['/api/tickets/{id}/attachments'].post.requestBody.content['multipart/form-data']);
      assert.ok(docs.body.paths['/api/tickets/{id}/attachments/{attachmentId}'].get.security);
      assert.equal(docs.body.components.securitySchemes.bearer.scheme, 'bearer');
      for (const route of ['/api/auth/login', '/api/tickets', '/api/tickets/{id}/comments', '/api/users/{id}/role', '/api/dashboard']) assert.ok(docs.body.paths[route]);
      assert.equal((await fetch(`${base}/api/docs`)).status, 200);
      const good = await fetch(`${base}/health`, { headers: { Origin: 'http://localhost:3000' } });
      const bad = await fetch(`${base}/health`, { headers: { Origin: 'https://untrusted.example' } });
      assert.equal(good.headers.get('access-control-allow-origin'), 'http://localhost:3000');
      assert.notEqual(bad.headers.get('access-control-allow-origin'), 'https://untrusted.example');
    });
    await t.test('login is rate limited and authentication fails closed when Redis is unavailable', async () => {
      let limited = false;
      for (let i = 0; i < 11; i++) {
        const response = await call('POST', '/api/auth/login', undefined, { email: 'missing@example.test', password });
        if (response.status === 429) { limited = true; assert.equal(response.headers.get('retry-after'), '60'); break; }
      }
      assert.ok(limited);
      app!.get(RedisService).onModuleDestroy();
      assert.equal((await call('GET', '/api/users/me', tokens.AGENT)).status, 503);
      assert.equal((await call('GET', '/health')).status, 200);
    });
  } finally {
    if (notificationQueue) await notificationQueue.obliterate({ force: true });
    if (app) await app.close();
    await prisma.$disconnect();
    if (created) await admin.$executeRawUnsafe(`DROP DATABASE "${name}"`);
    await admin.$disconnect();
    let cursor = '0';
    do { const result = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100); cursor = result[0]; if (result[1].length) await redis.del(...result[1]); } while (cursor !== '0');
    redis.disconnect(); process.env.DATABASE_URL = originalUrl;
  }
});
