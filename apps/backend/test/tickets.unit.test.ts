import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { TicketsService } from '../src/tickets/tickets.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { Identity } from '../src/security/access';
import { DashboardCache } from '../src/dashboard/dashboard.cache';

const cache = { invalidate: async () => assert.fail('Unexpected invalidation') } as unknown as DashboardCache;

const employee: Identity = { id: 'employee', role: 'EMPLOYEE', jti: 'unused', exp: 0 };
const notifications = { assigned: async () => { throw new Error('Unexpected enqueue'); } } as unknown as NotificationsService;
const agent: Identity = { ...employee, role: 'AGENT' };
test('ticket service denies employee mutations before opening a transaction', async () => {
  const service = new TicketsService({} as PrismaService, notifications, cache);
  await assert.rejects(service.update('id', { status: 'IN_PROGRESS' }, employee), ForbiddenException);
});
test('ticket service hides an inaccessible ticket and scopes lookup to owner', async () => {
  let where: unknown;
  const service = new TicketsService({ ticket: { findFirst: async (args: { where: unknown }) => { where = args.where; return null; } } } as unknown as PrismaService, notifications, cache);
  await assert.rejects(service.accessible('id', employee), NotFoundException);
  assert.deepEqual(where, { id: 'id', createdById: 'employee' });
});
test('ticket service rejects nonexistent categories before creation', async () => {
  const service = new TicketsService({ category: { findUnique: async () => null } } as unknown as PrismaService, notifications, cache);
  await assert.rejects(service.create({ title: 'Test', description: 'Test', categoryId: 'missing' }, employee), BadRequestException);
});
test('ticket service rejects skipped and backward transitions without writes', async () => {
  let writes = 0;
  const tx = { $queryRaw: async () => [{ status: 'IN_PROGRESS' }], ticket: { update: async () => { writes++; } } };
  const service = new TicketsService({ $transaction: (fn: (client: unknown) => unknown) => fn(tx) } as unknown as PrismaService, notifications, cache);
  await assert.rejects(service.update('id', { status: 'CLOSED' }, agent), ConflictException);
  await assert.rejects(service.update('id', { status: 'OPEN' }, agent), ConflictException);
  assert.equal(writes, 0);
});
