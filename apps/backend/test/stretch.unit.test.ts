import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import sharp from 'sharp';
import { validateScreenshot, maxBytes } from '../src/attachments/screenshot';
import { AttachmentsService } from '../src/attachments/attachments.service';
import { ObjectStorage } from '../src/attachments/object-storage.service';
import { DashboardCache } from '../src/dashboard/dashboard.cache';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/security/redis.service';
import { TicketsService } from '../src/tickets/tickets.service';

const png = async () => sharp({ create: { width: 4, height: 4, channels: 3, background: 'white' } }).png().toBuffer();

test('screenshots require a valid, bounded PNG or JPEG, with safe download names', async () => {
  const image = { originalname: 'sample.png', mimetype: 'image/png', buffer: await png() };
  const jpg = { originalname: '../screen".jpeg', mimetype: 'image/jpeg', buffer: await sharp(image.buffer).jpeg().toBuffer() };
  assert.equal((await validateScreenshot(image)).sizeBytes, image.buffer.length);
  assert.equal((await validateScreenshot(jpg)).filename, 'screen_.jpg');
  await assert.rejects(validateScreenshot(), BadRequestException);
  await assert.rejects(validateScreenshot({ ...image, buffer: Buffer.alloc(0) }), BadRequestException);
  await assert.rejects(validateScreenshot({ ...image, buffer: image.buffer.subarray(0, 20) }), BadRequestException);
  await assert.rejects(validateScreenshot({ ...image, buffer: Buffer.from('plain text') }), UnsupportedMediaTypeException);
  await assert.rejects(validateScreenshot({ ...jpg, originalname: 'fake.png' }), UnsupportedMediaTypeException);
  await assert.rejects(validateScreenshot({ ...image, buffer: Buffer.alloc(maxBytes + 1) }), PayloadTooLargeException);
});

test('on database insert failure the uploaded object is removed', async () => {
  const calls: string[] = [];
  const service = new AttachmentsService(
    { attachment: { create: async () => { throw new Error('insert failed'); } } } as unknown as PrismaService,
    { accessible: async () => ({}) } as unknown as TicketsService,
    { put: async (id: string) => { calls.push(id); }, remove: async (id: string) => { calls.push(id); } } as unknown as ObjectStorage,
  );
  await assert.rejects(service.upload('ticket', { id: 'owner', role: 'EMPLOYEE', jti: '', exp: 0 },
    { originalname: 'test.png', mimetype: 'image/png', buffer: await png() }), /insert failed/);
  assert.equal(calls.length, 2);
  assert.equal(calls[0], calls[1]);
});

test('cache faults preserve the database result and never hide a query failure', async () => {
  const expected = { byStatus: { OPEN: 1, IN_PROGRESS: 0, RESOLVED: 0, CLOSED: 0 }, unassigned: 1 };
  const failure = () => { throw new Error('cache unavailable'); };
  for (const mget of [failure, () => [null, null], () => ['1', 'bad JSON']]) {
    const cache = new DashboardCache({ client: { mget, eval: failure, multi: failure } } as unknown as RedisService);
    let calls = 0;
    assert.deepEqual(await cache.getOrLoad(async () => { calls++; return expected; }), expected);
    assert.equal(calls, 1);
    await cache.invalidate();
    await assert.rejects(cache.getOrLoad(async () => { throw new Error('query failed'); }), /query failed/);
  }
});
