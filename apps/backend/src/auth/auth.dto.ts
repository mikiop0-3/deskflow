import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Matches, MaxLength, MinLength, ValidateBy } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { PASSWORD_COMPLEXITY } from './password-policy';

class EmailDto {
  @ApiProperty({ example: 'employee@example.test', maxLength: 254 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() @MaxLength(254) email!: string;
}

function PasswordField(description: string) {
  return applyDecorators(
    ApiProperty({ format: 'password', writeOnly: true, minLength: 6, description }),
    IsString(), MinLength(6), MaxLength(72),
    ValidateBy({ name: 'bcryptBytes', validator: { validate: (v: unknown) => typeof v === 'string' && Buffer.byteLength(v) <= 72,
      defaultMessage: () => 'password must be at most 72 UTF-8 bytes' } }),
  );
}

export class LoginDto extends EmailDto {
  // Previously created accounts may predate the registration rules.
  @PasswordField('6+ characters, at most 72 UTF-8 bytes.')
  password!: string;
}

export class RegisterDto extends EmailDto {
  @PasswordField('6+ characters with an uppercase letter, a digit and a symbol. At most 72 UTF-8 bytes.')
  @Matches(PASSWORD_COMPLEXITY, { message: 'password must include an uppercase letter, a digit and a symbol' })
  password!: string;

  @ApiProperty({ maxLength: 120 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Matches(/\S/) @MaxLength(120) name!: string;
}
