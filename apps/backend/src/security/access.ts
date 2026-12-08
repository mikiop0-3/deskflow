import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Request } from 'express';
import { Role } from '../generated/prisma/client';

export const Public = () => SetMetadata('public', true);
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
export interface Identity { id: string; role: Role; jti: string; exp: number }
export interface AuthRequest extends Request { identity: Identity; requestId: string }
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): Identity =>
  context.switchToHttp().getRequest<AuthRequest>().identity);
