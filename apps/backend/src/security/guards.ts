import { CanActivate, ExecutionContext, ForbiddenException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import { Role } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';
import { AuthRequest } from './access';
import { TokenConfig } from './token.config';
import { RedisService } from './redis.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly jwt: JwtService,
    private readonly config: TokenConfig, private readonly redis: RedisService, private readonly users: UsersService) {}
  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>('public', [context.getHandler(), context.getClass()])) return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const match = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException('Valid Bearer token required.');
    let payload: { sub: string; jti: string; exp: number };
    try {
      payload = await this.jwt.verifyAsync(match[1], { secret: this.config.secret, algorithms: ['HS256'],
        issuer: this.config.issuer, audience: this.config.audience });
      if (!isUUID(payload.sub) || !isUUID(payload.jti) || !Number.isInteger(payload.exp)) throw new Error();
    } catch { throw new UnauthorizedException('Invalid or expired access token.'); }
    if (await this.redis.revoked(payload.jti)) throw new UnauthorizedException('Access token revoked.');
    const user = await this.users.findIdentity(payload.sub);
    if (!user) throw new UnauthorizedException('Account unavailable.');
    request.identity = { id: user.id, role: user.role, jti: payload.jti, exp: payload.exp };
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<Role[]>('roles', [context.getHandler(), context.getClass()]);
    if (roles && !roles.includes(context.switchToHttp().getRequest<AuthRequest>().identity?.role)) {
      throw new ForbiddenException('Insufficient permissions.');
    }
    return true;
  }
}

@Injectable()
export class LoginRateGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const scope = context.getHandler().name;
    const count = await this.redis.limit(scope, request.ip ?? 'unknown');
    if (count > (scope === 'register' ? 5 : 10)) {
      context.switchToHttp().getResponse().setHeader('Retry-After', '60');
      throw new HttpException('Too many attempts. Try again later.', 429);
    }
    return true;
  }
}
