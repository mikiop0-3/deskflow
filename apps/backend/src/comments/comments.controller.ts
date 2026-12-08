import { CommentResponse, ApiPage } from '../common/responses';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags, ApiResponse } from '@nestjs/swagger';
import { ApiProtected } from '../common/api';
import { PageDto } from '../common/dto';
import { CurrentUser, Identity } from '../security/access';
import { CreateCommentDto } from './comments.dto';
import { CommentsService } from './comments.service';
@ApiTags('Comments') @ApiProtected() @Controller('api/tickets/:id/comments')
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}
  @ApiResponse({ status: 201, type: CommentResponse })
  @Post() @ApiOperation({ summary: 'Comment on accessible ticket; EMPLOYEE must own ticket' })
  create(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCommentDto, @CurrentUser() user: Identity) { return this.comments.create(id, dto.body, user); }
  @ApiPage(CommentResponse)
  @Get() @ApiOperation({ summary: 'Paginated comments with author and timestamp; same ticket visibility' })
  list(@Param('id', ParseUUIDPipe) id: string, @Query() query: PageDto, @CurrentUser() user: Identity) { return this.comments.list(id, query, user); }
}
