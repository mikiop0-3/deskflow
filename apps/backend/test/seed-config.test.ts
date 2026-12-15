import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { readSeedAccounts, SeedConfigurationError } from '../prisma/seed-data';

function environment(): NodeJS.ProcessEnv {
  return Object.fromEntries(['ADMIN', 'AGENT', 'EMPLOYEE'].flatMap((role) => [
    [`SEED_${role}_EMAIL`, `${role.toLowerCase()}@example.test`],
    [`SEED_${role}_PASSWORD`, randomBytes(24).toString('hex')],
  ]));
}

test('seed configuration requires all credentials and never includes a secret in errors', () => {
  for (const role of ['ADMIN', 'AGENT', 'EMPLOYEE']) {
    const env = environment();
    const secret = env[`SEED_${role}_PASSWORD`]!;
    delete env[`SEED_${role}_EMAIL`];
    assert.throws(() => readSeedAccounts(env), (error: unknown) =>
      error instanceof SeedConfigurationError && !error.message.includes(secret));
    env[`SEED_${role}_EMAIL`] = `${role.toLowerCase()}@example.test`;
    delete env[`SEED_${role}_PASSWORD`];
    assert.throws(() => readSeedAccounts(env), SeedConfigurationError);
  }
});

test('only demo mode accepts a shared six-character seed password', () => {
  const env = environment();
  const short = 'M' + randomBytes(2).toString('hex').slice(0, 3) + '2!';
  for (const role of ['ADMIN', 'AGENT', 'EMPLOYEE']) env[`SEED_${role}_PASSWORD`] = short;
  assert.throws(() => readSeedAccounts(env), SeedConfigurationError);
  env.SEED_DEMO_MODE = 'true';
  assert.equal(readSeedAccounts(env).length, 3);
  for (const invalid of [short.slice(1), short.toLowerCase(), short.replace(/\d/g, 'a'), short.replace('!', ' '), 'A1!' + 'é'.repeat(35)]) {
    env.SEED_ADMIN_PASSWORD = invalid;
    assert.throws(() => readSeedAccounts(env), SeedConfigurationError);
  }
});

test('seed configuration normalizes email and rejects duplicates, weak and truncated passwords', () => {
  const env = environment();
  env.SEED_ADMIN_EMAIL = ' Admin@Example.Test ';
  assert.equal(readSeedAccounts(env)[0].email, 'admin@example.test');
  env.SEED_AGENT_EMAIL = 'ADMIN@example.test';
  assert.throws(() => readSeedAccounts(env), SeedConfigurationError);
  env.SEED_AGENT_EMAIL = 'agent@example.test';
  env.SEED_AGENT_PASSWORD = env.SEED_ADMIN_PASSWORD;
  assert.throws(() => readSeedAccounts(env), SeedConfigurationError);
  env.SEED_AGENT_PASSWORD = randomBytes(4).toString('hex');
  assert.throws(() => readSeedAccounts(env), SeedConfigurationError);
  env.SEED_AGENT_PASSWORD = '\u00e9'.repeat(40); // 40 characters, 80 UTF-8 bytes.
  assert.throws(() => readSeedAccounts(env), SeedConfigurationError);
});
