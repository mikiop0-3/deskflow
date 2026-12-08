import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { TokenConfig } from './token.config';
import { RedisService } from './redis.service';
import { JwtAuthGuard, RolesGuard, LoginRateGuard } from './guards';

@Global()
@Module({ imports: [JwtModule.register({}), UsersModule],
  providers: [TokenConfig, RedisService, JwtAuthGuard, RolesGuard, LoginRateGuard],
  exports: [JwtModule, TokenConfig, RedisService, JwtAuthGuard, RolesGuard, LoginRateGuard] })
export class SecurityModule {}
