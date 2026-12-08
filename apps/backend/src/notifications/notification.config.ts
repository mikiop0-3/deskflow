import { isEmail } from 'class-validator';
import { readPort } from '../config';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be configured.`);
  return value;
}
function integer(name: string, fallback: number, min: number, max: number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`Invalid ${name}.`);
  return value;
}
export function queueConfig() {
  const name = process.env.NOTIFICATION_QUEUE ?? 'ticket-notifications';
  const prefix = process.env.NOTIFICATION_QUEUE_PREFIX ?? 'deskflow';
  if (![name, prefix].every(value => /^[a-zA-Z0-9_-]{1,80}$/.test(value))) throw new Error('Invalid notification queue name/prefix.');
  return { name, prefix, host: required('REDIS_HOST'), port: readPort('REDIS_PORT', 6379),
    backoff: integer('NOTIFICATION_BACKOFF_MS', 10000, 100, 300000),
    concurrency: integer('NOTIFICATION_CONCURRENCY', 2, 1, 10) };
}
export function smtpConfig() {
  const from = required('SMTP_FROM');
  if (!isEmail(from) || /[\r\n]/.test(from)) throw new Error('SMTP_FROM must be a single email address.');
  const secure = process.env.SMTP_SECURE ?? 'false';
  if (!['true', 'false'].includes(secure)) throw new Error('Invalid SMTP_SECURE.');
  return { host: required('SMTP_HOST'), port: readPort('SMTP_PORT', 1025), from,
    secure: secure === 'true', timeout: integer('SMTP_TIMEOUT_MS', 5000, 100, 30000) };
}
