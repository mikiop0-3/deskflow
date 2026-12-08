import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TicketsService } from '../tickets/tickets.service';
import { Identity } from '../security/access';
import { authorSummary } from '../users/users.service';
import { offset, PageDto, pageResult } from '../common/dto';
@Injectable()
export class CommentsService {
  constructor(private readonly prisma: PrismaService, private readonly tickets: TicketsService) {}
  async create(ticketId: string, body: string, user: Identity) {
    await this.tickets.accessible(ticketId, user);
    return this.prisma.comment.create({ data: { ticketId, body, authorId: user.id }, include: { author: { select: authorSummary } } });
  }
  async list(ticketId: string, query: PageDto, user: Identity) {
    await this.tickets.accessible(ticketId, user);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.comment.findMany({ where: { ticketId }, include: { author: { select: authorSummary } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], skip: offset(query), take: query.pageSize }),
      this.prisma.comment.count({ where: { ticketId } }),
    ], { isolationLevel: 'RepeatableRead' });
    return pageResult(items, total, query);
  }
}
