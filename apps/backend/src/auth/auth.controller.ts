import { UserResponse, TokenResponse } from '../common/responses';
import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Identity, Public } from '../security/access';
import { LoginRateGuard } from '../security/guards';
import { ApiProtected } from '../common/api';
import { UsersService } from '../users/users.service';
import { LoginDto, RegisterDto } from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('Authentication')
@ApiResponse({ status: 400, description: 'Invalid fields; unknown properties including role are rejected.' })
@ApiResponse({ status: 429, description: 'IP attempt limit exceeded; Retry-After header in seconds.' })
@ApiResponse({ status: 503, description: 'Authentication storage unavailable.' })
@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly users: UsersService) {}
  @ApiResponse({ status: 201, type: UserResponse })
  @Public() @Post('register') @UseGuards(LoginRateGuard)
  @ApiOperation({ summary: 'Register an EMPLOYEE; public, 5 attempts/IP/minute' })
  @ApiResponse({ status: 409, description: 'Registration details conflict.' })
  register(@Body() dto: RegisterDto) { return this.auth.register(dto); }
  @Public() @Post('login') @HttpCode(200) @UseGuards(LoginRateGuard)
  @ApiOperation({ summary: 'Login; public, 10 attempts/IP/minute' })
  @ApiResponse({ status: 200, type: TokenResponse })
  @ApiResponse({ status: 401, description: 'Invalid email or password.' })
  login(@Body() dto: LoginDto) { return this.auth.login(dto); }
  @Post('logout') @HttpCode(204) @ApiProtected()
  @ApiOperation({ summary: 'Revoke this access token in Redis until expiry (all authenticated roles)' })
  logout(@CurrentUser() user: Identity) { return this.auth.logout(user); }
  @ApiResponse({ status: 200, type: UserResponse })
  @Get('me') @ApiProtected() @ApiOperation({ summary: 'Own profile (all authenticated roles); alias of GET /api/users/me' })
  me(@CurrentUser() user: Identity) { return this.users.profile(user.id); }
}
