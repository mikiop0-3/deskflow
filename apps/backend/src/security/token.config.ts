import { Injectable } from '@nestjs/common';

@Injectable()
export class TokenConfig {
  readonly secret = process.env.JWT_SECRET ?? '';
  readonly ttl = Number(process.env.JWT_TTL_SECONDS ?? 900);
  readonly issuer = 'deskflow';
  readonly audience = 'deskflow-api';
  constructor() {
    if (Buffer.byteLength(this.secret) < 32 || !Number.isInteger(this.ttl) || this.ttl < 300 || this.ttl > 3600) {
      throw new Error('Configure a JWT_SECRET of at least 32 bytes and JWT_TTL_SECONDS from 300 to 3600.');
    }
  }
}
