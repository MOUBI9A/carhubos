import { Controller, Post, Body, HttpCode, HttpStatus, Res, Get, Delete, UseGuards, Req, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto, VerifyEmailDto, ResendVerificationDto, DeleteAccountDto, ForgotPasswordDto, ResetPasswordDto, LoginCodeDto, DemoDto, PasswordDto, CodeDto } from './dto/auth.dto';
import { TwoStepService } from './two-step.service';
import { readTicket } from './two-step';
import type { Response, Request } from 'express';
import { AuthGuard } from './auth.guard';
import { DEMO_HOURS } from './demo';
import { AllowUnverified } from '../common/decorators/allow-unverified.decorator';
import { AllowIncompleteOnboarding } from '../common/decorators/allow-incomplete-onboarding.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { visitorIp } from '../common/visitor';
import { toEmailLocale } from '../email/verification-email';

const configuredAuthThrottle = Number(process.env.AUTH_THROTTLE_LIMIT ?? 5);
const AUTH_THROTTLE_LIMIT =
  Number.isFinite(configuredAuthThrottle) && configuredAuthThrottle > 0
    ? configuredAuthThrottle
    : 5;

/** The session lives in a cookie that scripts of the page cannot read. */
const openSession = (res: Response, token: string, hours = 7 * 24) =>
  res.cookie('infinity_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: hours * 60 * 60 * 1000,
  });

@AllowUnverified()
@AllowIncompleteOnboarding()
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private twoStep: TwoStepService,
  ) {}

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60000 } })
  @Post('register')
  async register(
    @Body() registerDto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.authService.register(
      registerDto,
      toEmailLocale(req.cookies?.NEXT_LOCALE),
    );

    // Set HttpOnly cookie for the session
    openSession(res, data.access_token);

    return data;
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(@Body() loginDto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const data = await this.authService.login(loginDto, visitorIp(req));
    // With the second step on, the password alone opens nothing.
    if (data.access_token) openSession(res, data.access_token);
    return data;
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('login/code')
  async loginCode(@Body() dto: LoginCodeDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const userId = readTicket(dto.ticket);
    if (!userId) throw new UnauthorizedException({ code: 'LOGIN_AGAIN', message: 'Too much time passed. Type your password again.' });
    await this.twoStep.check(userId, dto.code, toEmailLocale(req.cookies?.NEXT_LOCALE));
    const data = await this.authService.issueSessionForUser(userId);
    openSession(res, data.access_token);
    return data;
  }

  /** "Try the demo": no account, no password. The visitor sees an example agency and can change nothing in it. */
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('demo')
  async demo(@Body() dto: DemoDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { access_token, user } = await this.authService.openDemo(dto.as ?? 'OWNER', req.cookies?.['infinity_token']);
    openSession(res, access_token, DEMO_HOURS);
    return { user };
  }

  @UseGuards(AuthGuard)
  @Get('two-step')
  twoStepStatus(@CurrentUser() user: any) {
    return this.twoStep.status(user.id);
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60000 } })
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('two-step/start')
  twoStepStart(@CurrentUser() user: any, @Body() dto: PasswordDto) {
    return this.twoStep.start(user.id, dto.password);
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT * 2, ttl: 60000 } })
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('two-step/confirm')
  twoStepConfirm(@CurrentUser() user: any, @Body() dto: CodeDto, @Req() req: Request) {
    return this.twoStep.confirm(user.id, dto.code, toEmailLocale(req.cookies?.NEXT_LOCALE));
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60000 } })
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('two-step/off')
  twoStepOff(@CurrentUser() user: any, @Body() dto: PasswordDto, @Req() req: Request) {
    return this.twoStep.off(user.id, dto.password, toEmailLocale(req.cookies?.NEXT_LOCALE));
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT * 2, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('verify-email')
  async verifyEmail(
    @Body() dto: VerifyEmailDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.authService.verifyEmail(dto.token);

    // Only a fresh confirmation signs in; a used link does not.
    if ('access_token' in data && typeof data.access_token === 'string') openSession(res, data.access_token);

    return data;
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    return this.authService.requestPasswordReset(dto.email, toEmailLocale(req.cookies?.NEXT_LOCALE));
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.password);
  }

  @Throttle({ default: { limit: AUTH_THROTTLE_LIMIT, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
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

    return this.authService.resendVerification(
      dto,
      userId,
      toEmailLocale(req.cookies?.NEXT_LOCALE),
    );
  }

  @UseGuards(AuthGuard)
  @Get('verification-status')
  getVerificationStatus(@CurrentUser() user: any) {
    return this.authService.getVerificationStatus(user.id);
  }

  @HttpCode(HttpStatus.OK)
  /** Ends every open session, also on a lost phone; this device gets a new one. */
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('logout-everywhere')
  async logoutEverywhere(@CurrentUser() user: any, @Res({ passthrough: true }) res: Response) {
    if (user.isImpersonated) throw new BadRequestException('Leave the agency first.');
    await this.authService.endAllSessions(user.id);
    openSession(res, (await this.authService.issueSessionForUser(user.id)).access_token);
    return { done: true };
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('infinity_token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });
    return { message: 'Logged out successfully' };
  }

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
    openSession(res, data.access_token);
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
