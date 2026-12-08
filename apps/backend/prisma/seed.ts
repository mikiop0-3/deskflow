import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { readSeedAccounts, seedDatabase, SeedConfigurationError, SeedConflictError } from './seed-data';

async function main(): Promise<void> {
  const accounts = readSeedAccounts(process.env);
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new SeedConfigurationError('DATABASE_URL must be configured.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await seedDatabase(prisma, accounts);
    console.log('Seed complete: four fixed categories and one account per role are present.');
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  // Do not print ORM/connection exceptions, credentials, or password hashes.
  console.error(error instanceof SeedConfigurationError || error instanceof SeedConflictError
    ? error.message : 'Seed failed. Check database readiness and seed configuration.');
  process.exitCode = 1;
});
