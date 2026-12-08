import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcryptjs';
import { randomBytes, randomUUID } from 'node:crypto';
import { UsersService } from '../users/users.service';
import { RedisService } from '../security/redis.service';
import { TokenConfig } from '../security/token.config';
import { Identity } from '../security/access';
import { LoginDto, RegisterDto } from './auth.dto';

@Injectable()
export class AuthService {
  // Equal bcrypt work for unknown accounts; no committed password or password hash.
  private readonly dummyHash = hash(randomBytes(24).toString('hex'), 12);
  constructor(private readonly users: UsersService, private readonly jwt: JwtService,
    private readonly config: TokenConfig, private readonly redis: RedisService) {}
  register(dto: RegisterDto) { return hash(dto.password, 12).then(passwordHash => this.users.register(dto.name, dto.email, passwordHash)); }
  async login(dto: LoginDto) {
    const user = await this.users.findCredentials(dto.email);
    const matches = await compare(dto.password, user?.passwordHash ?? await this.dummyHash);
    if (!user || !matches) throw new UnauthorizedException('Invalid email or password.');
    const accessToken = await this.jwt.signAsync({}, { secret: this.config.secret, algorithm: 'HS256',
      issuer: this.config.issuer, audience: this.config.audience, subject: user.id,
      jwtid: randomUUID(), expiresIn: this.config.ttl });
    return { accessToken, tokenType: 'Bearer', expiresIn: this.config.ttl };
  }
  async logout(user: Identity) { await this.redis.revoke(user.jti, user.exp); }
}
