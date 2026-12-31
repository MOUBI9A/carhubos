import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  MinLength,
  IsString,
  IsIn,
  IsBoolean,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { NormalizeEmail } from '../../common/decorators/normalize-email.decorator';

export class LoginDto {
  @NormalizeEmail()
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(200)
  password: string;
}

export class RegisterDto {
  @NormalizeEmail()
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(200)
  password: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsIn(['OWNER', 'AGENT', 'RENTER'])
  role?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  agencyName?: string;

  /** Only for a client: the number an agency calls to confirm a rental. */
  @IsOptional()
  @Matches(/^\+?[\d\s().-]{8,24}$/, { message: 'Write a phone number the agency can call.' })
  phone?: string;

  /** Only for a client: the key of the link "/my/<key>" that an agency sent. */
  @IsOptional()
  @IsString()
  @MaxLength(140)
  space?: string;

  /** With the link of an agency: yes to its wishes and offers. */
  @IsOptional()
  @IsBoolean()
  offers?: boolean;
}

export class VerifyEmailDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  token: string;
}

export class ResendVerificationDto {
  @IsOptional()
  @NormalizeEmail()
  @IsEmail()
  email?: string;
}

export class ForgotPasswordDto {
  @NormalizeEmail()
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  token: string;

  @IsString()
  @MinLength(8)
  @MaxLength(200)
  password: string;
}

export class DeleteAccountDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  reason?: string;
}

/** After the password: the proof of the first step, and the code of the phone or an emergency code. */
export class DemoDto {
  @IsOptional()
  @IsIn(['OWNER', 'AGENT', 'RENTER'])
  as?: 'OWNER' | 'AGENT' | 'RENTER';
}

export class LoginCodeDto {
  @IsString()
  @MaxLength(300)
  ticket: string;

  @IsString()
  @MaxLength(20)
  code: string;
}

export class PasswordDto {
  @IsString()
  @MaxLength(200)
  password: string;
}

export class CodeDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s/g, '') : value))
  @Matches(/^\d{6}$/)
  code: string;
}
