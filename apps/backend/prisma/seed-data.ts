import { hash } from 'bcryptjs';
import { PrismaClient, Role } from '../src/generated/prisma/client';
import { PASSWORD_COMPLEXITY } from '../src/auth/password-policy';

export const CATEGORY_NAMES = ['Hardware', 'Software', 'Network', 'Access'] as const;
export const BCRYPT_ROUNDS = 12;

export class SeedConfigurationError extends Error {}
export class SeedConflictError extends Error {}

export type SeedAccount = { name: string; email: string; password: string; role: Role };

export function readSeedAccounts(env: NodeJS.ProcessEnv): SeedAccount[] {
  const demo = env.SEED_DEMO_MODE === 'true';
  const accounts = [Role.ADMIN, Role.AGENT, Role.EMPLOYEE].map((role) => {
    const email = env[`SEED_${role}_EMAIL`]?.trim().toLowerCase();
    const password = env[`SEED_${role}_PASSWORD`] ?? '';
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new SeedConfigurationError(`Set SEED_${role}_EMAIL to a valid email address.`);
    }
    const length = [...password].length;
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new SeedConfigurationError(`SEED_${role}_PASSWORD must be at most 72 UTF-8 bytes.`);
    }
    if (length < 16 && !demo) {
      throw new SeedConfigurationError(`SEED_${role}_PASSWORD must contain at least 16 characters.`);
    }
    if (length < 16 && (length < 6 || !PASSWORD_COMPLEXITY.test(password))) {
      throw new SeedConfigurationError('Short demo passwords need 6+ characters with an uppercase letter, a digit and a symbol.');
    }
    return { name: `DeskFlow ${role[0]}${role.slice(1).toLowerCase()}`, email, password, role };
  });
  if (new Set(accounts.map(({ email }) => email)).size !== accounts.length) {
    throw new SeedConfigurationError('Seed account email addresses must be distinct.');
  }
  if (!demo && new Set(accounts.map(({ password }) => password)).size !== accounts.length) {
    throw new SeedConfigurationError('Use a different password for each seed account.');
  }
  return accounts;
}

export async function seedDatabase(prisma: PrismaClient, accounts: SeedAccount[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Serialize concurrent seed runs, scoped to this database and transaction.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(427141, 2)`;
    for (const name of CATEGORY_NAMES) {
      await tx.category.upsert({ where: { name }, create: { name }, update: {} });
    }
    for (const account of accounts) {
      const existing = await tx.user.findUnique({ where: { email: account.email } });
      if (existing) {
        // Never promote an existing account or reset its password as a side effect of startup.
        if (existing.role !== account.role) {
          throw new SeedConflictError(`The configured ${account.role} seed email belongs to another role. Resolve this explicitly before retrying.`);
        }
        continue;
      }
      await tx.user.create({ data: {
        name: account.name,
        email: account.email,
        role: account.role,
        passwordHash: await hash(account.password, BCRYPT_ROUNDS),
      } });
    }
  }, { timeout: 60_000 });
}
