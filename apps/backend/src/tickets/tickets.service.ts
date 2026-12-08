import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, Ticket, TicketStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Identity } from '../security/access';
import { authorSummary } from '../users/users.service';
import { offset, PageDto, pageResult } from '../common/dto';
import { CreateTicketDto, TicketQueryDto, UpdateTicketDto } from './tickets.dto';

const relations = { category: true, createdBy: { select: authorSummary }, assignee: { select: authorSummary } } as const;
const nextStatus: Partial<Record<TicketStatus, TicketStatus>> = { OPEN: 'IN_PROGRESS', IN_PROGRESS: 'RESOLVED', RESOLVED: 'CLOSED' };

@Injectable()
export class TicketsService {
  constructor(private readonly prisma: PrismaService) {}
  private visibility(user: Identity): Prisma.TicketWhereInput { return user.role === 'EMPLOYEE' ? { createdById: user.id } : {}; }
  async accessible(id: string, user: Identity) {
    const ticket = await this.prisma.ticket.findFirst({ where: { id, ...this.visibility(user) }, include: relations });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    return ticket;
  }
  async create(dto: CreateTicketDto, user: Identity) {
    if (!await this.prisma.category.findUnique({ where: { id: dto.categoryId } })) throw new BadRequestException('Category does not exist.');
    return this.prisma.ticket.create({ data: { title: dto.title, description: dto.description,
      categoryId: dto.categoryId, priority: dto.priority, createdById: user.id, status: 'OPEN' }, include: relations });
  }
  async list(query: TicketQueryDto, user: Identity) {
    const where = { ...this.visibility(user), status: query.status, priority: query.priority };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.ticket.findMany({ where, include: relations, orderBy: [{ createdAt: query.sort }, { id: query.sort }], skip: offset(query), take: query.pageSize }),
      this.prisma.ticket.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    return pageResult(items, total, query);
  }
  async update(id: string, dto: UpdateTicketDto, user: Identity) {
    if (user.role === 'EMPLOYEE') throw new ForbiddenException('Agent or Admin required.');
    if (Object.values(dto).every(value => value === undefined)) throw new BadRequestException('Supply status, priority or assigneeId.');
    return this.prisma.$transaction(async tx => {
      // Serializes edits so the audit oldValue always reflects the actual prior row.
      const [ticket] = await tx.$queryRaw<Ticket[]>`SELECT * FROM "Ticket" WHERE id = ${id}::uuid FOR UPDATE`;
      if (!ticket) throw new NotFoundException('Ticket not found.');
      if (dto.status !== undefined && dto.status !== ticket.status && nextStatus[ticket.status] !== dto.status) {
        throw new ConflictException('Invalid status transition.');
      }
      if (dto.assigneeId) {
        // Share lock prevents a concurrent role change between validation and assignment.
        const [assignee] = await tx.$queryRaw<Array<{ role: Role }>>`SELECT role FROM "User" WHERE id = ${dto.assigneeId}::uuid FOR SHARE`;
        if (!assignee || assignee.role !== 'AGENT') throw new BadRequestException('Assignee must be an existing Agent.');
      }
      const history: Prisma.TicketHistoryCreateManyInput[] = [];
      if (dto.status !== undefined && dto.status !== ticket.status) history.push({ ticketId: id, actorId: user.id, field: 'status', oldValue: ticket.status, newValue: dto.status });
      if (dto.assigneeId !== undefined && dto.assigneeId !== ticket.assigneeId) history.push({ ticketId: id, actorId: user.id, field: 'assigneeId', oldValue: ticket.assigneeId, newValue: dto.assigneeId });
      const updated = await tx.ticket.update({ where: { id }, data: { status: dto.status, priority: dto.priority, assigneeId: dto.assigneeId }, include: relations });
      if (history.length) await tx.ticketHistory.createMany({ data: history });
      return updated;
    });
  }
  async history(id: string, query: PageDto, user: Identity) {
    await this.accessible(id, user);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.ticketHistory.findMany({ where: { ticketId: id }, include: { actor: { select: authorSummary } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], skip: offset(query), take: query.pageSize }),
      this.prisma.ticketHistory.count({ where: { ticketId: id } }),
    ], { isolationLevel: 'RepeatableRead' });
    return pageResult(items, total, query);
  }
  categories() { return this.prisma.category.findMany({ orderBy: { name: 'asc' } }); }
  agents() { return this.prisma.user.findMany({ where: { role: 'AGENT' }, select: authorSummary, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 100 }); }
}
