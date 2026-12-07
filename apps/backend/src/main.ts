import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { readPort } from './config';

async function bootstrap(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL must be configured.');
  }

  const port = readPort('PORT', 4000);
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  app.enableCors({ origin: process.env.FRONTEND_URL ?? 'http://localhost:3000' });
  await app.listen(port, '0.0.0.0');
}

void bootstrap().catch(() => {
  // Connection strings and underlying driver errors may contain credentials.
  console.error('Backend startup failed. Check the configured environment and dependencies.');
  process.exitCode = 1;
});
