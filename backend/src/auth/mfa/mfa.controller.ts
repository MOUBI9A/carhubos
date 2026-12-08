import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { MfaService } from './mfa.service';
import { VerifyMfaDto } from '../dto/auth.dto';
import { AuthGuard } from '../auth.guard';
import { AllowUnverified } from '../../common/decorators/allow-unverified.decorator';
import { AllowIncompleteOnboarding } from '../../common/decorators/allow-incomplete-onboarding.decorator';
import { AllowMfaPending } from '../../common/decorators/allow-mfa-pending.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

/**
 * P1-04 Slice 2 (design PR #60 §5.2): MFA enrolment + verification.
 *
 * All three routes accept a short-lived MFA challenge token (issued by
 * password login instead of a full session) via @AllowMfaPending, or a
 * full session (voluntary enrolment during grace / re-verification).
 * AuthGuard rejects challenge tokens everywhere else.
 *
 * Throttling mirrors auth.controller.ts' env-config pattern; the
 * per-user failure counter + lockout in MfaService is the primary
 * brute-force control (design §5.2 step 3, §2 T8).
 */
const configuredMfaThrottle = Number(process.env.MFA_THROTTLE_LIMIT ?? 5);
const MFA_THROTTLE_LIMIT =
  Number.isFinite(configuredMfaThrottle) && configuredMfaThrottle > 0
    ? configuredMfaThrottle
    : 5;

const configuredMfaThrottleTtl = Number(
  process.env.MFA_THROTTLE_TTL_MS ?? process.env.AUTH_THROTTLE_TTL_MS ?? 60000,
);
const MFA_THROTTLE_TTL_MS =
  Number.isFinite(configuredMfaThrottleTtl) && configuredMfaThrottleTtl > 0
    ? configuredMfaThrottleTtl
    : 60000;

function setSessionCookie(res: Response, accessToken: string) {
  res.cookie('infinity_token', accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

@AllowUnverified()
@AllowIncompleteOnboarding()
@AllowMfaPending()
@UseGuards(AuthGuard)
@Controller('auth/mfa')
export class MfaController {
  constructor(private mfaService: MfaService) {}

  @Throttle({ default: { limit: MFA_THROTTLE_LIMIT, ttl: MFA_THROTTLE_TTL_MS } })
  @HttpCode(HttpStatus.OK)
  @Post('enrol')
  async enrol(@CurrentUser() user: any) {
    return this.mfaService.startEnrollment(user.id);
  }

  @Throttle({ default: { limit: MFA_THROTTLE_LIMIT, ttl: MFA_THROTTLE_TTL_MS } })
  @HttpCode(HttpStatus.OK)
  @Post('enrol/confirm')
  async enrolConfirm(
    @CurrentUser() user: any,
    @Body() dto: VerifyMfaDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.mfaService.confirmEnrollment(user.id, dto.code);
    if (data.access_token) {
      setSessionCookie(res, data.access_token);
    }
    return data;
  }

  @Throttle({ default: { limit: MFA_THROTTLE_LIMIT, ttl: MFA_THROTTLE_TTL_MS } })
  @HttpCode(HttpStatus.OK)
  @Post('verify')
  async verify(
    @CurrentUser() user: any,
    @Body() dto: VerifyMfaDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.mfaService.verify(user.id, dto.code);
    if (data.access_token) {
      setSessionCookie(res, data.access_token);
    }
    return data;
  }
}
