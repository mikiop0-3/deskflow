import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '../generated/prisma/client';
import { PageDto, offset, pageResult } from '../common/dto';

export const publicUser = { id: true, name: true, email: true, role: true, createdAt: true, updatedAt: true } as const;
export const authorSummary = { id: true, name: true } as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}
  findIdentity(id: string) { return this.prisma.user.findUnique({ where: { id }, select: { id: true, role: true } }); }
  findCredentials(email: string) { return this.prisma.user.findUnique({ where: { email } }); }
  async profile(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: publicUser });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }
  async register(name: string, email: string, passwordHash: string) {
    try { return await this.prisma.user.create({ data: { name, email, passwordHash, role: Role.EMPLOYEE }, select: publicUser }); }
    catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Unable to register with these details.');
      throw error;
    }
  }
  async list(query: PageDto) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ select: publicUser, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: offset(query), take: query.pageSize }),
      this.prisma.user.count(),
    ], { isolationLevel: 'RepeatableRead' });
    return pageResult(items, total, query);
  }
  async changeRole(id: string, role: Role) {
    try { return await this.prisma.user.update({ where: { id }, data: { role }, select: publicUser }); }
    catch (error) {
      if ((error as { code?: string }).code === 'P2025') throw new NotFoundException('User not found.');
      throw error;
    }
  }
}
