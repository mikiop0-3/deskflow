import { UserResponse, ApiPage } from '../common/responses';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiOperation, ApiTags, ApiResponse } from '@nestjs/swagger';
import { CurrentUser, Identity, Roles } from '../security/access';
import { ApiProtected } from '../common/api';
import { PageDto } from '../common/dto';
import { ChangeRoleDto } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('Users') @ApiProtected() @Controller('api/users')
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @ApiResponse({ status: 200, type: UserResponse })
  @Get('me') @ApiOperation({ summary: 'Own profile (all authenticated roles)' })
  me(@CurrentUser() user: Identity) { return this.users.profile(user.id); }
  @ApiPage(UserResponse)
  @Get() @Roles('ADMIN') @ApiOperation({ summary: 'List users (ADMIN)' })
  list(@Query() query: PageDto) { return this.users.list(query); }
  @ApiResponse({ status: 200, type: UserResponse })
  @Patch(':id/role') @Roles('ADMIN') @ApiOperation({ summary: 'Change role (ADMIN); effective on next authenticated request' })
  role(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeRoleDto) { return this.users.changeRole(id, dto.role); }
}
