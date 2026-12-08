import { isEmail, isUUID } from 'class-validator';

export interface AssignmentEmail {
  version: 1;
  historyId: string;
  ticketId: string;
  title: string;
  recipient: { id: string; name: string; email: string };
  actor: { id: string; name: string };
}
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const keys = (v: Record<string, unknown>, expected: string[]) => Object.keys(v).sort().join(',') === expected.sort().join(',');
export function validAssignment(value: unknown): value is AssignmentEmail {
  if (!object(value) || !keys(value, ['version', 'historyId', 'ticketId', 'title', 'recipient', 'actor'])) return false;
  const { recipient, actor } = value;
  return value.version === 1 && isUUID(value.historyId) && isUUID(value.ticketId) && text(value.title, 200) &&
    object(recipient) && keys(recipient, ['id', 'name', 'email']) && isUUID(recipient.id) && text(recipient.name, 120) &&
    text(recipient.email, 254) && isEmail(recipient.email) && !/[\r\n]/.test(recipient.email) &&
    object(actor) && keys(actor, ['id', 'name']) && isUUID(actor.id) && text(actor.name, 120);
}
export const assignmentJobId = (historyId: string) => `assignment-${historyId}`;
export function assignmentMessage(data: AssignmentEmail, from: string) {
  return {
    from, to: { name: data.recipient.name, address: data.recipient.email },
    messageId: `<${assignmentJobId(data.historyId)}@${from.split('@')[1]}>`,
    subject: `[DeskFlow] Assigned: ${data.title.replace(/[\r\n]/g, ' ')}`,
    text: [
      `Hello ${data.recipient.name},`, '', 'A ticket has been assigned to you.',
      `Ticket: ${data.title}`, `Ticket ID: ${data.ticketId}`,
      `Assigned by: ${data.actor.name} (${data.actor.id})`,
      `Recipient: ${data.recipient.name} <${data.recipient.email}>`,
      `Assignment event: ${data.historyId}`, '', 'Sign in to DeskFlow to view the ticket.',
    ].join('\n'),
  };
}
