import { Transform } from 'class-transformer';
import { IsEmail, IsString, Matches, MaxLength, MinLength, ValidateBy } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'employee@example.test', maxLength: 254 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() @MaxLength(254) email!: string;

  @ApiProperty({ format: 'password', writeOnly: true, minLength: 16, description: '16+ characters, at most 72 UTF-8 bytes.' })
  @IsString() @MinLength(16) @MaxLength(72)
  @ValidateBy({ name: 'bcryptBytes', validator: { validate: (v: unknown) => typeof v === 'string' && Buffer.byteLength(v) <= 72,
    defaultMessage: () => 'password must be at most 72 UTF-8 bytes' } })
  password!: string;
}

export class RegisterDto extends LoginDto {
  @ApiProperty({ maxLength: 120 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Matches(/\S/) @MaxLength(120) name!: string;
}
