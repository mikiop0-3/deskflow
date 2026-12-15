import {
  Controller, Get, Param, ParseUUIDPipe, Post, Query, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiProtected } from '../common/api';
import { PageDto } from '../common/dto';
import { ApiPage, AuthorResponse } from '../common/responses';
import { CurrentUser, Identity } from '../security/access';
import { AttachmentsService } from './attachments.service';
import { maxBytes, Screenshot } from './screenshot';

class AttachmentResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) ticketId!: string;
  @ApiProperty({ format: 'uuid' }) uploadedById!: string;
  @ApiProperty({ type: AuthorResponse }) uploadedBy!: AuthorResponse;
  @ApiProperty() filename!: string;
  @ApiProperty({ enum: ['image/png', 'image/jpeg'] }) contentType!: string;
  @ApiProperty({ minimum: 1, maximum: maxBytes }) sizeBytes!: number;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

@ApiTags('Attachments')
@ApiProtected()
@Controller('api/tickets/:id/attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post()
  @ApiOperation({ summary: 'Upload a screenshot to an accessible ticket (owner or support)',
    description: 'One PNG or JPEG, up to 5 MiB and 24 megapixels. Original bytes are retained.' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiResponse({ status: 201, type: AttachmentResponse })
  @ApiResponse({ status: 413, description: 'Screenshot exceeds 5 MiB.' })
  @ApiResponse({ status: 415, description: 'Unsupported or mismatched image type.' })
  // Multer signals LIMIT_FILE_SIZE when it reaches the limit. Accept exactly 5 MiB.
  @UseInterceptors(FileInterceptor('file', { limits: { files: 1, fields: 0, parts: 2, fileSize: maxBytes + 1 } }))
  upload(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: Identity, @UploadedFile() file?: Screenshot) {
    return this.attachments.upload(id, user, file);
  }

  @Get()
  @ApiOperation({ summary: 'List screenshots on an accessible ticket (owner or support)' })
  @ApiPage(AttachmentResponse)
  list(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: Identity, @Query() query: PageDto) {
    return this.attachments.list(id, user, query);
  }

  @Get(':attachmentId')
  @ApiOperation({ summary: 'Download a screenshot on an accessible ticket (owner or support)' })
  @ApiResponse({ status: 200, content: {
    'image/png': { schema: { type: 'string', format: 'binary' } },
    'image/jpeg': { schema: { type: 'string', format: 'binary' } },
  } })
  async download(@Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string, @CurrentUser() user: Identity) {
    const { row, contents } = await this.attachments.download(id, attachmentId, user);
    return new StreamableFile(contents, { type: row.contentType, length: contents.length,
      disposition: 'attachment; filename="' + row.filename + '"' });
  }
}
