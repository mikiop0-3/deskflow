import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node dist-tools/prisma/seed.js',
  },
  datasource: {
    // Generate/validate are offline operations. This credential-free fallback
    // keeps Docker builds independent of secrets; it cannot be used by the API.
    url: process.env.DATABASE_URL ?? 'postgresql://127.0.0.1:1/deskflow',
  },
});
