import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  MinLength,
  IsString,
  IsIn,
  Length,
} from 'class-validator';
import { NormalizeEmail } from '../../common/decorators/normalize-email.decorator';

export class LoginDto {
  @NormalizeEmail()
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsNotEmpty()
  @MinLength(8)
  password: string;
}

export class RegisterDto {
  @NormalizeEmail()
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsNotEmpty()
  @MinLength(8)
  password: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsIn(['OWNER', 'AGENT', 'RENTER'])
  role?: string;

  @IsOptional()
  @IsString()
  agencyName?: string;
}

export class VerifyEmailDto {
  @IsString()
  @IsNotEmpty()
  token: string;
}

export class ResendVerificationDto {
  @IsOptional()
  @NormalizeEmail()
  @IsEmail()
  email?: string;
}

export class DeleteAccountDto {
  @IsNotEmpty()
  @IsString()
  password: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

/**
 * P1-04 Slice 2: second-factor code submitted to
 * `POST /auth/mfa/verify` / `POST /auth/mfa/enrol/confirm`. Accepts a
 * 6-digit TOTP code or a recovery code (XXXX-XXXX, dash optional) — the
 * service distinguishes by shape after normalization. Length is only a
 * coarse sanity bound here; correctness is decided server-side.
 */
export class VerifyMfaDto {
  @IsString()
  @IsNotEmpty()
  @Length(6, 64)
  code: string;
}

