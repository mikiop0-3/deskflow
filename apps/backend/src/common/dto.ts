import { Type } from 'class-transformer';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class PageDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number) @IsInt() @Min(1) @Max(100)
  pageSize = 20;
}

// Unlike IsOptional, a supplied null must still pass validation.
export const Optional = () => ValidateIf((_object, value) => value !== undefined);
export const offset = (query: PageDto) => (query.page - 1) * query.pageSize;
export const pageResult = <T>(items: T[], total: number, query: PageDto) => ({
  items, total, page: query.page, pageSize: query.pageSize,
  totalPages: Math.ceil(total / query.pageSize),
});
