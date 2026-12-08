import { TicketResponse, HistoryResponse, CategoryResponse, AuthorResponse, ApiPage } from '../common/responses';
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags, ApiResponse } from '@nestjs/swagger';
import { ApiProtected } from '../common/api';
import { PageDto } from '../common/dto';
import { CurrentUser, Identity, Roles } from '../security/access';
import { CreateTicketDto, TicketQueryDto, UpdateTicketDto } from './tickets.dto';
import { TicketsService } from './tickets.service';

@ApiTags('Tickets') @ApiProtected() @Controller('api/tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}
  @ApiResponse({ status: 201, type: TicketResponse })
  @Post() @ApiOperation({ summary: 'Create OPEN ticket (all roles); creator comes from token identity' })
  create(@Body() dto: CreateTicketDto, @CurrentUser() user: Identity) { return this.tickets.create(dto, user); }
  @ApiPage(TicketResponse)
  @Get() @ApiOperation({ summary: 'Paginated tickets; EMPLOYEE sees own, AGENT/ADMIN see all' })
  list(@Query() query: TicketQueryDto, @CurrentUser() user: Identity) { return this.tickets.list(query, user); }
  @ApiResponse({ status: 200, type: [AuthorResponse] })
  @Get('agents') @Roles('AGENT', 'ADMIN') @ApiOperation({ summary: 'Eligible assignees (AGENT/ADMIN); first 100 by name' })
  agents() { return this.tickets.agents(); }
  @ApiResponse({ status: 200, type: TicketResponse })
  @Get(':id') @ApiOperation({ summary: 'Ticket detail; EMPLOYEE must own ticket' })
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: Identity) { return this.tickets.accessible(id, user); }
  @ApiResponse({ status: 200, type: TicketResponse })
  @Patch(':id') @Roles('AGENT', 'ADMIN') @ApiOperation({ summary: 'Change status/priority/assignment atomically with history (AGENT/ADMIN)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTicketDto, @CurrentUser() user: Identity) { return this.tickets.update(id, dto, user); }
  @ApiPage(HistoryResponse)
  @Get(':id/history') @ApiOperation({ summary: 'Chronological history; same visibility as ticket' })
  history(@Param('id', ParseUUIDPipe) id: string, @Query() query: PageDto, @CurrentUser() user: Identity) { return this.tickets.history(id, query, user); }
}

@ApiTags('Categories') @ApiProtected() @Controller('api/categories')
export class CategoriesController {
  constructor(private readonly tickets: TicketsService) {}
  @ApiResponse({ status: 200, type: [CategoryResponse] })
  @Get() @ApiOperation({ summary: 'List fixed categories (all authenticated roles)' })
  list() { return this.tickets.categories(); }
}
