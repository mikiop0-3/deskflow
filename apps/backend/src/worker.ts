import { createServer } from 'node:http';
import { UnrecoverableError, Worker } from 'bullmq';
import Redis from 'ioredis';
import { readPort } from './config';

async function bootstrap(): Promise<void> {
  const host = process.env.REDIS_HOST ?? 'redis';
  const port = readPort('REDIS_PORT', 6379);
  const healthPort = readPort('WORKER_HEALTH_PORT', 4001);
  let stopping = false;
  let ready = false;

  // Reserved queue: no producers or application job handlers exist in this stage.
  const worker = new Worker('deskflow-foundation', async () => {
    throw new UnrecoverableError('No job handlers are configured in the foundation stage.');
  }, {
    connection: { host, port, maxRetriesPerRequest: null },
    concurrency: 1,
  });

  // A separate, fail-fast connection keeps health checks bounded during outages.
  const probe = new Redis({
    host,
    port,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 2000,
    commandTimeout: 2000,
  });

  worker.on('ready', () => { ready = true; });
  worker.on('error', () => { console.error('Worker connection error.'); });
  worker.on('failed', () => { console.error('Worker rejected an unsupported foundation job.'); });
  probe.on('error', () => { /* Readiness reports the unavailable dependency. */ });

  const server = createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== '/health') {
      response.writeHead(404).end();
      return;
    }
    void (async () => {
      let healthy = false;
      try {
        healthy = !stopping && ready && worker.isRunning() && await probe.ping() === 'PONG';
      } catch {
        healthy = false;
      }
      response.writeHead(healthy ? 200 : 503, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      }).end(JSON.stringify({ status: healthy ? 'ok' : 'error' }));
    })();
  });

  async function shutdown(exitCode: number): Promise<void> {
    if (stopping) return;
    stopping = true;
    ready = false;
    const deadline = setTimeout(() => process.exit(1), 10000);
    deadline.unref();
    server.close();
    try {
      await worker.close();
      probe.disconnect();
      clearTimeout(deadline);
      process.exitCode = exitCode;
    } catch {
      probe.disconnect();
      console.error('Worker shutdown failed.');
      process.exitCode = 1;
    }
  }

  process.once('SIGINT', () => { void shutdown(0); });
  process.once('SIGTERM', () => { void shutdown(0); });
  server.once('error', () => {
    console.error('Worker health server failed.');
    void shutdown(1);
  });
  server.listen(healthPort, '0.0.0.0');
}

void bootstrap().catch(() => {
  console.error('Worker startup failed. Check the configured environment.');
  process.exitCode = 1;
});
