import { applyDecorators, Type } from '@nestjs/common';
import { ApiExtraModels, ApiProperty, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { Priority, Role, TicketStatus } from '../generated/prisma/client';

export class AuthorResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}
export class UserResponse extends AuthorResponse {
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ enum: Role }) role!: Role;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}
export class CategoryResponse extends AuthorResponse {}
export class TokenResponse {
  @ApiProperty({ description: 'Sensitive signed JWT; use Authorization: Bearer <accessToken>.' }) accessToken!: string;
  @ApiProperty({ example: 'Bearer' }) tokenType!: string;
  @ApiProperty({ example: 900 }) expiresIn!: number;
}
export class TicketResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: TicketStatus }) status!: TicketStatus;
  @ApiProperty({ enum: Priority }) priority!: Priority;
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty({ format: 'uuid' }) createdById!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) assigneeId!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: CategoryResponse }) category!: CategoryResponse;
  @ApiProperty({ type: AuthorResponse }) createdBy!: AuthorResponse;
  @ApiProperty({ type: AuthorResponse, nullable: true }) assignee!: AuthorResponse | null;
}
export class CommentResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) ticketId!: string;
  @ApiProperty({ format: 'uuid' }) authorId!: string;
  @ApiProperty() body!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: AuthorResponse }) author!: AuthorResponse;
}
export class HistoryResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) ticketId!: string;
  @ApiProperty({ format: 'uuid' }) actorId!: string;
  @ApiProperty({ enum: ['status', 'assigneeId'] }) field!: string;
  @ApiProperty({ type: String, nullable: true }) oldValue!: string | null;
  @ApiProperty({ type: String, nullable: true }) newValue!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: AuthorResponse }) actor!: AuthorResponse;
}
export class StatusCounts {
  @ApiProperty() OPEN!: number;
  @ApiProperty() IN_PROGRESS!: number;
  @ApiProperty() RESOLVED!: number;
  @ApiProperty() CLOSED!: number;
}
export class DashboardResponse {
  @ApiProperty({ type: StatusCounts }) byStatus!: StatusCounts;
  @ApiProperty() unassigned!: number;
}
export const ApiPage = (model: Type<unknown>) => applyDecorators(ApiExtraModels(model), ApiResponse({ status: 200,
  schema: { type: 'object', required: ['items', 'total', 'page', 'pageSize', 'totalPages'], properties: {
    items: { type: 'array', items: { $ref: getSchemaPath(model) } }, total: { type: 'integer' },
    page: { type: 'integer' }, pageSize: { type: 'integer' }, totalPages: { type: 'integer' },
  } } }));
