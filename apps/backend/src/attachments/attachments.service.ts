import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { offset, PageDto, pageResult } from '../common/dto';
import { PrismaService } from '../prisma/prisma.service';
import { Identity } from '../security/access';
import { TicketsService } from '../tickets/tickets.service';
import { authorSummary } from '../users/users.service';
import { ObjectStorage } from './object-storage.service';
import { Screenshot, validateScreenshot } from './screenshot';

const include = { uploadedBy: { select: authorSummary } };

@Injectable()
export class AttachmentsService {
  private readonly log = new Logger(AttachmentsService.name);
  constructor(private readonly prisma: PrismaService, private readonly tickets: TicketsService,
    private readonly storage: ObjectStorage) {}

  async upload(ticketId: string, user: Identity, file?: Screenshot) {
    await this.tickets.accessible(ticketId, user);
    const metadata = await validateScreenshot(file);
    const id = randomUUID();
    await this.storage.put(id, file!.buffer, metadata.contentType);
    try {
      return await this.prisma.attachment.create({
        data: { id, ticketId, uploadedById: user.id, ...metadata }, include,
      });
    } catch (error) {
      // MinIO cannot join the PostgreSQL transaction. Compensate on insert failure.
      try { await this.storage.remove(id); }
      catch { this.log.error('Orphan screenshot needs cleanup: ' + id); }
      throw error;
    }
  }

  async list(ticketId: string, user: Identity, query: PageDto) {
    await this.tickets.accessible(ticketId, user);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.attachment.findMany({ where: { ticketId }, include,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: offset(query), take: query.pageSize }),
      this.prisma.attachment.count({ where: { ticketId } }),
    ], { isolationLevel: 'RepeatableRead' });
    return pageResult(items, total, query);
  }

  async download(ticketId: string, id: string, user: Identity) {
    await this.tickets.accessible(ticketId, user);
    const row = await this.prisma.attachment.findFirst({ where: { ticketId, id } });
    if (!row) throw new NotFoundException('Screenshot not found.');
    return { row, contents: await this.storage.get(row.id, row.sizeBytes) };
  }
}
