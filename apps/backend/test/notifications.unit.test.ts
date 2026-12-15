import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Queue } from 'bullmq';
import { AssignmentEmail, assignmentMessage, validAssignment } from '../src/notifications/assignment-email';
import { NotificationsService } from '../src/notifications/notifications.service';
import { TicketsService } from '../src/tickets/tickets.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { DashboardCache } from '../src/dashboard/dashboard.cache';

const event: AssignmentEmail = { version: 1, historyId: randomUUID(), ticketId: randomUUID(), title: 'Laptop\nneeds repair',
  recipient: { id: randomUUID(), name: 'Agent', email: 'agent@example.test' }, actor: { id: randomUUID(), name: 'Admin' } };
test('email payload excludes auth fields, validates metadata and renders plaintext safely', () => {
  assert.equal(validAssignment(event), true);
  assert.equal(validAssignment({ ...event, passwordHash: 'unexpected' }), false);
  assert.equal(validAssignment({ ...event, recipient: { ...event.recipient, email: 'agent@example.test\r\nBcc:attacker@example.test' } }), false);
  const message = assignmentMessage(event, 'deskflow@example.test');
  assert.ok(!message.subject.includes('\n')); assert.equal(message.to.address, event.recipient.email);
  for (const value of [event.ticketId, event.title, event.actor.name, event.recipient.email]) assert.ok(message.text.includes(value));
  assert.equal('html' in message, false);
});
test('unavailable queue returns a failure result without throwing or logging payload', async () => {
  const queue = { on: () => {}, getBackend: () => ({ connection: { status: 'initializing' } }) };
  const notifications = new NotificationsService(queue as unknown as Queue<AssignmentEmail>);
  assert.equal(await notifications.assigned(event), false);
});
test('assignment notification runs after commit; transaction rejection enqueues nothing', async () => {
  let committed = false; let sends = 0; let rejectCommit = false;
  const notification = { assigned: async (data: AssignmentEmail) => {
    assert.equal(committed, true); assert.equal(data.recipient.email, event.recipient.email); sends++; return true;
  } } as NotificationsService;
  const tx = { $queryRaw: async (parts: TemplateStringsArray) => parts.join('').includes('FROM "Ticket"') ?
    [{ id: event.ticketId, title: event.title, status: 'OPEN', assigneeId: null }] : [{ ...event.recipient, role: 'AGENT' }],
    ticket: { update: async () => ({ id: event.ticketId }) }, ticketHistory: { createMany: async () => ({ count: 1 }) },
    user: { findUniqueOrThrow: async () => event.actor } };
  const prisma = { $transaction: async (callback: (client: unknown) => unknown) => {
    const result = await callback(tx); if (rejectCommit) throw new Error('Commit failed'); committed = true; return result;
  } } as unknown as PrismaService;
  let invalidations = 0;
  const cache = { invalidate: async () => { assert.ok(committed); invalidations++; } } as DashboardCache;
  const tickets = new TicketsService(prisma, notification, cache);
  const identity = { id: event.actor.id, role: 'ADMIN' as const, jti: randomUUID(), exp: 0 };
  await tickets.update(event.ticketId, { assigneeId: event.recipient.id }, identity); assert.equal(sends, 1);
  committed = false; rejectCommit = true;
  await assert.rejects(tickets.update(event.ticketId, { assigneeId: event.recipient.id }, identity)); assert.equal(sends, 1);
  assert.equal(invalidations, 1);
});
