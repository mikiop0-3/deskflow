import { Job, UnrecoverableError, Worker } from 'bullmq';
import nodemailer from 'nodemailer';
import { assignmentMessage, validAssignment } from './assignment-email';
import { queueConfig, smtpConfig } from './notification.config';

export function createEmailProcessor(config = smtpConfig()) {
  const transport = nodemailer.createTransport({ host: config.host, port: config.port, secure: config.secure,
    connectionTimeout: config.timeout, greetingTimeout: config.timeout, socketTimeout: config.timeout,
    dnsTimeout: config.timeout, disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false });
  return {
    async process(job: Pick<Job, 'name' | 'data'>) {
      if (job.name !== 'ticket-assigned' || !validAssignment(job.data)) throw new UnrecoverableError('Invalid assignment email job.');
      try {
        const result = await transport.sendMail(assignmentMessage(job.data, config.from));
        if (result.accepted.length !== 1 || result.rejected.length) throw new Error('Recipient not accepted.');
        return { messageId: result.messageId };
      } catch {
        // SMTP replies can contain recipient details. Store/log only a safe reason.
        throw new Error('SMTP delivery failed.');
      }
    },
    close() { transport.close(); },
  };
}
export function createEmailWorker(config = queueConfig(), smtp = smtpConfig()) {
  const processor = createEmailProcessor(smtp);
  const worker = new Worker(config.name, job => processor.process(job), {
    prefix: config.prefix, connection: { host: config.host, port: config.port, maxRetriesPerRequest: null },
    concurrency: config.concurrency,
  });
  return { worker, close: async () => { await worker.close(); processor.close(); } };
}
