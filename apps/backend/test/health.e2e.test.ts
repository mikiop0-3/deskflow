import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Test } from '@nestjs/testing';
import { HealthModule } from '../src/health/health.module';
import { PrismaService } from '../src/prisma/prisma.service';

async function requestHealth(query: () => Promise<unknown>) {
  const module = await Test.createTestingModule({ imports: [HealthModule] })
    .overrideProvider(PrismaService)
    .useValue({ $queryRaw: query })
    .compile();
  const app = module.createNestApplication({ logger: false });
  try {
    await app.listen(0, '127.0.0.1');
    const response = await fetch(`${await app.getUrl()}/health`);
    return { status: response.status, headers: response.headers, body: await response.json() };
  } finally {
    await app.close();
  }
}

test('GET /health returns 200 when the API can query the database', async () => {
  const response = await requestHealth(async () => [{ '?column?': 1 }]);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(response.body, { status: 'ok', api: 'up', database: 'up' });
});

test('GET /health returns a sanitized 503 when the database fails', async () => {
  const response = await requestHealth(async () => {
    throw new Error('Private driver details: postgresql://user:secret@private-host/deskflow');
  });
  assert.equal(response.status, 503);
  assert.deepEqual(response.body, { status: 'error', api: 'up', database: 'down' });
  assert.ok(!JSON.stringify(response.body).includes('secret'));
  assert.ok(!JSON.stringify(response.body).includes('private-host'));
});

test('GET /health returns 503 instead of waiting indefinitely for the database', async () => {
  const response = await requestHealth(() => new Promise(() => {}));
  assert.equal(response.status, 503);
  assert.deepEqual(response.body, { status: 'error', api: 'up', database: 'down' });
});
