import { createServer } from 'node:http';
import Redis from 'ioredis';
import { readPort } from './config';
import { queueConfig } from './notifications/notification.config';
import { createEmailWorker } from './notifications/email.processor';

async function bootstrap(): Promise<void> {
  const config = queueConfig();
  const { host, port } = config;
  const healthPort = readPort('WORKER_HEALTH_PORT', 4001);
  let stopping = false;
  let ready = false;

  const consumer = createEmailWorker(config);
  const { worker } = consumer;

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
  worker.on('completed', job => console.log(JSON.stringify({ event: 'assignment_email_sent', jobId: job.id, attemptsMade: job.attemptsMade })));
  worker.on('failed', (job, error) => console.error(JSON.stringify({ event: 'assignment_email_failed', jobId: job?.id,
    attemptsMade: job?.attemptsMade, maxAttempts: job?.opts.attempts,
    terminal: error.name === 'UnrecoverableError' || (job?.attemptsMade ?? 0) >= (job?.opts.attempts ?? 1) })));
  worker.on('stalled', jobId => console.warn(JSON.stringify({ event: 'assignment_email_stalled', jobId })));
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
      await consumer.close();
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
