import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';
export class CreateCommentDto {
  @ApiProperty({ maxLength: 10000 }) @IsString() @Matches(/\S/) @MaxLength(10000) body!: string;
}
