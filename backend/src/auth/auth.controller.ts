import { Controller, Post, Body, HttpCode, HttpStatus, Res, Get, Delete, UseGuards, Req, BadRequestException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto, VerifyEmailDto, ResendVerificationDto, DeleteAccountDto } from './dto/auth.dto';
import type { Response, Request } from 'express';
import { AuthGuard } from './auth.guard';
import { BotIdGuard } from '../common/guards/bot-id.guard';
import { AllowUnverified } from '../common/decorators/allow-unverified.decorator';
import { AllowIncompleteOnboarding } from '../common/decorators/allow-incomplete-onboarding.decorator';
import { AllowMfaPending } from '../common/decorators/allow-mfa-pending.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

const configuredAuthThrottle = Number(process.env.AUTH_THROTTLE_LIMIT ?? 5);
const AUTH_THROTTLE_LIMIT =
  Number.isFinite(configuredAuthThrottle) && configuredAuthThrottle > 0
    ? configuredAuthThrottle
    : 5;

const configuredAuthThrottleTtl = Number(process.env.AUTH_THROTTLE_TTL_MS ?? 60000);
const AUTH_THROTTLE_TTL_MS =
  Number.isFinite(configuredAuthThrottleTtl) && configuredAuthThrottleTtl > 0
    ? configuredAuthThrottleTtl
    : 60000;

@AllowUnverified()
@AllowIncompleteOnboarding()
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: AUTH_THROTTLE_TTL_MS } })
  @UseGuards(BotIdGuard)
  @Post('register')
  async register(
    @Body() registerDto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.authService.register(registerDto);

    // Set HttpOnly cookie for the session
    res.cookie('infinity_token', data.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return data;
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: AUTH_THROTTLE_TTL_MS } })
  @HttpCode(HttpStatus.OK)
  @UseGuards(BotIdGuard)
  @Post('login')
  async login(@Body() loginDto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const data = await this.authService.login(loginDto);

    // P1-04 Slice 2: an MFA challenge token only lives 10 minutes and
    // only reaches the MFA endpoints — its cookie mirrors that lifetime
    // instead of the normal 7-day session cookie.
    const isMfaChallenge = (data as any).mfaRequired === true;
    res.cookie('infinity_token', data.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: isMfaChallenge ? 10 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000,
    });

    return data;
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT * 2, ttl: AUTH_THROTTLE_TTL_MS } })
  @HttpCode(HttpStatus.OK)
  @UseGuards(BotIdGuard)
  @Post('verify-email')
  async verifyEmail(
    @Body() dto: VerifyEmailDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.authService.verifyEmail(dto.token);

    if (data.access_token) {
      res.cookie('infinity_token', data.access_token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    }

    return data;
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: AUTH_THROTTLE_TTL_MS } })
  @HttpCode(HttpStatus.OK)
  @UseGuards(BotIdGuard)
  @Post('resend-verification')
  async resendVerification(
    @Body() dto: ResendVerificationDto,
    @Req() req: Request,
  ) {
    const anyReq = req as any;
    let userId: string | undefined;
    if (anyReq.user?.id) {
      userId = anyReq.user.id;
    }

    return this.authService.resendVerification(dto, userId);
  }

  @UseGuards(AuthGuard)
  @Get('verification-status')
  getVerificationStatus(@CurrentUser() user: any) {
    return this.authService.getVerificationStatus(user.id);
  }

  // P1-04 Slice 1: logout is authenticated and revokes ALL of the user's
  // sessions server-side (AuthService.logout bumps tokenVersion), not just
  // clearing the cookie — a copied Bearer/access_token stops working too.
  // A stale/expired token gets 401 here; the frontend ignores logout
  // errors and clears local state regardless.
  // P1-04 Slice 2: @AllowMfaPending so a challenge-token holder can abort
  // the second step and revoke the challenge token itself (design §4).
  @AllowMfaPending()
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  async logout(
    @CurrentUser() user: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(user.id);
    res.clearCookie('infinity_token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });
    return { message: 'Logged out successfully' };
  }

  // P1-04 Slice 2: pending (challenge) tokens may reach /auth/me
  // (design §4 Phase 2) so the frontend can render the enrol/verify step.
  @AllowMfaPending()
  @UseGuards(AuthGuard)
  @Get('me')
  async getProfile(@CurrentUser() user: any) {
    const fresh = await this.authService.getFreshProfile(user.id, user);
    return { user: fresh };
  }

  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  @Post('exit-impersonation')
  async exitImpersonation(
    @CurrentUser() user: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!user?.isImpersonated || !user?.impersonatorId) {
      throw new BadRequestException('Not in an impersonation session.');
    }
    const data = await this.authService.issueSessionForUser(user.impersonatorId);
    res.cookie('infinity_token', data.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    return data;
  }

  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  @Delete('me')
  async deleteAccount(
    @CurrentUser() user: any,
    @Body() dto: DeleteAccountDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.deleteAccount(
      user.id,
      dto.password,
      dto.reason,
    );
    res.clearCookie('infinity_token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });
    return result;
  }
}
