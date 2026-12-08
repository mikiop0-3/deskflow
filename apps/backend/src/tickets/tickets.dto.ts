import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Priority, TicketStatus } from '../generated/prisma/client';
import { Optional, PageDto } from '../common/dto';

export class CreateTicketDto {
  @ApiProperty({ maxLength: 200 }) @IsString() @Matches(/\S/) @MaxLength(200) title!: string;
  @ApiProperty({ maxLength: 20000 }) @IsString() @Matches(/\S/) @MaxLength(20000) description!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() categoryId!: string;
  @ApiPropertyOptional({ enum: Priority, default: 'MEDIUM' }) @Optional() @IsEnum(Priority) priority?: Priority;
}

export class TicketQueryDto extends PageDto {
  @ApiPropertyOptional({ enum: TicketStatus }) @Optional() @IsEnum(TicketStatus) status?: TicketStatus;
  @ApiPropertyOptional({ enum: Priority }) @Optional() @IsEnum(Priority) priority?: Priority;
  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' }) @IsIn(['asc', 'desc']) sort: 'asc' | 'desc' = 'desc';
}

export class UpdateTicketDto {
  @ApiPropertyOptional({ enum: TicketStatus, description: 'Only the next state in OPEN → IN_PROGRESS → RESOLVED → CLOSED.' })
  @Optional() @IsEnum(TicketStatus) status?: TicketStatus;
  @ApiPropertyOptional({ enum: Priority }) @Optional() @IsEnum(Priority) priority?: Priority;
  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Existing AGENT user; null unassigns.' })
  @ValidateIf((_o, value) => value !== undefined && value !== null) @IsUUID() assigneeId?: string | null;
}
