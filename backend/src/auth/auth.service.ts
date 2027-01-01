import {
  Injectable,
  Logger,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { VaultStorageService } from '../vault/vault-storage.service';
import { UsersService } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import type { EmailLocale } from '../email/verification-email';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import * as bcrypt from 'bcryptjs';
import { today } from '../market/days';
import { forgetSession } from './auth.guard';
import { DEMO_CLIENT, DEMO_HOURS, DEMO_MAIL, DEMO_SLUG, demoDayKey } from './demo';
import { makeTicket } from './two-step';
import { WrongPasswords } from './wrong-passwords';
import * as crypto from 'crypto';
import { LoginDto, RegisterDto, ResendVerificationDto, DeleteAccountDto } from './dto/auth.dto';
import { ROLE_PRESETS } from '../common/capabilities';
import { startSubscription } from '../billing/start';
import { DEFAULT_PLAN_KEY } from '../common/plans';
import { slugForAgency } from '../market/slug';
import { ClientAccountsService } from '../client-accounts/client-accounts.service';
import { joinByEmail, joinClient } from '../client-accounts/join';

/** How long a "new password" link works. */
const RESET_LINK_MS = 60 * 60 * 1000;
/** The hash of a password nobody has. */
const NOBODY = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10);

@Injectable()
export class AuthService {
  private readonly wrongPasswords = new WrongPasswords();
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private prisma: PrismaService,
    @Optional() private emailService?: EmailService,
    @Optional() private auditLogs?: AuditLogsService,
    @Optional() private files?: VaultStorageService,
    @Optional() private clientAccounts?: ClientAccountsService,
  ) {}

  /**
   * Cryptographically secure SHA-256 hash.
   * Tokens are NEVER stored plaintext in the database.
   */
  private hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  async register(registerDto: RegisterDto, locale: EmailLocale = 'fr') {
    const existingUser = await this.usersService.findOneByEmail(
      registerDto.email,
    );
    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    // A client has no agency; the link of an agency says which rentals are theirs.
    const isClient = registerDto.role === 'RENTER';
    const waiting = isClient && registerDto.space ? await this.clientAccounts?.waiting(registerDto.space) : undefined;
    const phone = isClient ? registerDto.phone?.trim() || waiting?.phone : undefined;

    const hashedPassword = await bcrypt.hash(registerDto.password, 10);

    // Cryptographically secure verification token
    const rawVerificationToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawVerificationToken);
    const verificationExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    const result = await this.prisma.$transaction(async (tx) => {
      // agencyId is never accepted from the client; joining an existing agency
      // must go through a signed invite flow (out of scope). Public register can
      // only create a fresh agency (via agencyName) or a user with no agency.
      let agencyId: string | undefined;

      if (registerDto.agencyName && !isClient) {
        const agency = await tx.agency.create({
          data: {
            name: registerDto.agencyName,
            // The agency has its own website from the first minute: /agency/<this name>.
            subdomain: await slugForAgency(tx, registerDto.agencyName),
            contactEmail: registerDto.email,
            subscriptionTier: DEFAULT_PLAN_KEY,
            onboardingStatus: 'NOT_STARTED',
            onboardingCurrentStep: 1,
            // Automatic emails use the language the owner signed up in.
            emailLanguage: locale,
          },
        });
        agencyId = agency.id;

        await startSubscription(tx, agencyId, 'Signed up on the website.');
      }

      const user = await tx.user.create({
        data: {
          email: registerDto.email,
          password: hashedPassword,
          name: registerDto.name,
          role:
            registerDto.role || (registerDto.agencyName ? 'OWNER' : 'AGENT'),
          agencyId: agencyId,
          isVerified: false,
        },
      });

      if (phone) await tx.clientProfile.create({ data: { userId: user.id, phone } });
      if (waiting) {
        await joinClient(tx, waiting.id, user.id);
        if (registerDto.offers) await tx.customer.update({ where: { id: waiting.id }, data: { offersOk: true, offersAt: new Date(), offersBy: 'CLIENT' } });
      }

      // Seed OWNER membership if agency was created
      if (agencyId) {
        await tx.agencyMembership.create({
          data: {
            userId: user.id,
            agencyId,
            rolePreset: 'OWNER',
            capabilities: ROLE_PRESETS['OWNER'],
          },
        });
      }

      // Store hashed verification token
      if (tx.emailVerificationToken) {
        await tx.emailVerificationToken.create({
          data: {
            tokenHash,
            userId: user.id,
            email: user.email,
            expiresAt: verificationExpiry,
          },
        });
      }

      const payload = {
        sub: user.id,
        tv: user.tokenVersion,
        email: user.email,
        role: user.role,
        agencyId: user.agencyId,
        isVerified: false,
        onboardingStatus: agencyId ? 'NOT_STARTED' : undefined,
      };

      return {
        access_token: await this.jwtService.signAsync(payload),
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          agencyId: user.agencyId,
          isVerified: false,
          onboardingStatus: agencyId ? 'NOT_STARTED' : undefined,
        },
        ...(process.env.NODE_ENV !== 'production'
          ? { debugVerificationToken: rawVerificationToken }
          : {}),
      };
    });

    // Send transactional verification email (non-blocking outside transaction)
    let emailSent = false;
    if (this.emailService) {
      try {
        const sent = await this.emailService.sendVerificationEmail(
          registerDto.email,
          registerDto.name,
          rawVerificationToken,
          locale,
          isClient,
        );
        emailSent = sent?.success !== false;
      } catch (err: any) {
        // Log without leaking token
        // In dev or test this is handled; in prod error is logged
      }
    }

    return {
      ...result,
      emailSent,
      requiresVerification: true,
      message: 'Account created. Please verify your email to continue setup.',
    };
  }

  /**
   * "I forgot my password". Always gives the same answer, so nobody can use it
   * to find out who has an account.
   */
  async requestPasswordReset(email: string, locale: EmailLocale = 'fr') {
    const answer = { message: 'If this email has an account, a link is on its way.' };
    const user = await this.usersService.findOneByEmail(email);
    // The people of the demo company have no mailbox.
    if (!user || user.email.endsWith('@carhub.os') || user.email.endsWith(DEMO_MAIL)) return answer;
    const expires = Date.now() + RESET_LINK_MS;
    const token = `${user.id}.${expires}.${this.resetSignature(user.id, expires, user.password)}`;
    try {
      await this.emailService?.sendPasswordResetEmail(user.email, user.name, token, locale);
    } catch {
      // Same answer as for an unknown email; the person can simply ask again.
    }
    return answer;
  }

  /**
   * Sets the new password. The link is signed with the current password hash, so it
   * stops working by itself once the password has changed: no table of used links.
   */
  async resetPassword(token: string, newPassword: string) {
    const refused = () =>
      new BadRequestException({
        code: 'RESET_LINK_INVALID',
        message: 'This link is too old or was already used. Ask for a new one.',
      });
    const [userId, expiresText, signature] = token.trim().split('.');
    const expires = Number(expiresText);
    if (!userId || !signature || !Number.isFinite(expires) || expires < Date.now()) throw refused();

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw refused();
    const expected = Buffer.from(this.resetSignature(user.id, expires, user.password));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) throw refused();

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        password: await bcrypt.hash(newPassword, 10),
        // Whoever knew the old password is out, on every phone and computer.
        tokenVersion: { increment: 1 },
        // Opening the link proves that the mailbox is theirs.
        ...(user.isVerified ? {} : { isVerified: true, emailVerifiedAt: new Date() }),
      },
    });
    if (!user.isVerified) await this.welcomeClient(user);
    forgetSession(user.id);
    this.wrongPasswords.clear(user.email);
    return { message: 'Your password was changed.' };
  }

  /** The mailbox is theirs: the rentals that agencies wrote with this email appear in the account. */
  private async welcomeClient(user: { id: string; email: string; role: string }): Promise<void> {
    if (user.role !== 'RENTER') return;
    await joinByEmail(this.prisma, user).catch((err: Error) => this.logger.error(`Could not join the rentals of ${user.id}: ${err.message}`));
  }

  private resetSignature(userId: string, expires: number, passwordHash: string): string {
    return crypto
      .createHmac('sha256', process.env.JWT_SECRET as string)
      .update(`password-reset:${userId}:${expires}:${passwordHash}`)
      .digest('hex');
  }

  /**
   * Verifies an email using a submitted raw token string.
   */
  async verifyEmail(rawToken: string) {
    if (!rawToken || typeof rawToken !== 'string') {
      throw new BadRequestException('Verification token is required.');
    }

    const tokenHash = this.hashToken(rawToken.trim());

    const tokenRecord = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: { agency: true },
        },
      },
    });

    if (!tokenRecord) {
      throw new BadRequestException({
        code: 'INVALID_TOKEN',
        message: 'Verification link is invalid or has expired.',
      });
    }

    // Check if already used
    if (tokenRecord.usedAt) {
      // A used link only says "already confirmed". It must never sign anyone in
      // again, or an old email would stay a key to the account.
      if (tokenRecord.user.isVerified) {
        return {
          message: 'Email is already verified.',
          alreadyVerified: true,
          ...(tokenRecord.user.role === 'RENTER' ? { nextStep: 'PORTAL' } : {}),
        };
      }
      throw new BadRequestException({
        code: 'ALREADY_USED',
        message: 'This verification link has already been used.',
      });
    }

    // Check if expired
    if (new Date() > tokenRecord.expiresAt) {
      throw new BadRequestException({
        code: 'TOKEN_EXPIRED',
        message: 'Verification link has expired. Please request a new one.',
      });
    }

    // Consume token and mark user verified inside transaction
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.emailVerificationToken.update({
        where: { id: tokenRecord.id },
        data: { usedAt: now },
      });

      await tx.user.update({
        where: { id: tokenRecord.userId },
        data: {
          isVerified: true,
          emailVerifiedAt: now,
        },
      });
    });

    await this.welcomeClient(tokenRecord.user);

    // Mint updated session carrying isVerified: true
    // With the second step on, a link in an email is not enough to sign in.
    const session = tokenRecord.user.twoStepOn ? {} : await this.issueSessionForUser(tokenRecord.userId);
    const agencyOnboardingIncomplete =
      tokenRecord.user.role === 'OWNER' &&
      tokenRecord.user.agency?.onboardingStatus !== 'COMPLETED';

    return {
      message: 'Email verified successfully.',
      verified: true,
      nextStep: agencyOnboardingIncomplete ? 'ONBOARDING' : tokenRecord.user.role === 'RENTER' ? 'PORTAL' : 'DASHBOARD',
      ...session,
    };
  }

  /**
   * Resend verification email with abuse protection and rate-limiting cooldown.
   */
  async resendVerification(
    dto: ResendVerificationDto,
    currentUserId?: string,
    locale: EmailLocale = 'fr',
  ) {
    let user: any = null;

    if (currentUserId) {
      user = await this.prisma.user.findUnique({
        where: { id: currentUserId },
        include: { agency: true },
      });
    } else if (dto?.email) {
      user = await this.prisma.user.findUnique({
        where: { email: dto.email.trim().toLowerCase() },
        include: { agency: true },
      });
    }

    // Anti-enumeration: Return generic safe response if user not found
    if (!user) {
      return {
        success: true,
        message: 'If an account exists with this email, a verification link has been sent.',
        coolDownSeconds: 60,
      };
    }

    if (user.isVerified) {
      return {
        success: true,
        message: 'This email is already verified.',
        alreadyVerified: true,
      };
    }

    // Cooldown check (60 seconds)
    const latestToken = await this.prisma.emailVerificationToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });

    if (latestToken) {
      const elapsedSeconds = Math.floor(
        (Date.now() - new Date(latestToken.createdAt).getTime()) / 1000,
      );
      if (elapsedSeconds < 60) {
        const remaining = 60 - elapsedSeconds;
        throw new BadRequestException({
          code: 'COOLDOWN_ACTIVE',
          message: `Please wait ${remaining} seconds before requesting another email.`,
          retryAfterSeconds: remaining,
        });
      }
    }

    // Generate fresh cryptographically secure token
    const rawVerificationToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawVerificationToken);
    const verificationExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await this.prisma.emailVerificationToken.create({
      data: {
        tokenHash,
        userId: user.id,
        email: user.email,
        expiresAt: verificationExpiry,
      },
    });

    if (this.emailService) {
      const sent = await this.emailService.sendVerificationEmail(
        user.email,
        user.name,
        rawVerificationToken,
        locale,
        user.role === 'RENTER',
      );
      // Never tell someone to look for an email that did not leave.
      if (sent?.success === false) {
        throw new ServiceUnavailableException({
          code: 'EMAIL_NOT_SENT',
          message: 'The email could not be sent. Please try again in a few minutes.',
        });
      }
    }

    return {
      success: true,
      message: 'A fresh verification link has been sent to your email.',
      coolDownSeconds: 60,
    };
  }

  /**
   * Retrieves verification status for a user.
   */
  async getVerificationStatus(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isVerified: true,
        emailVerifiedAt: true,
        role: true,
        agencyId: true,
      },
    });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    return user;
  }

  /**
   * Re-issue a normal 7-day session for a user by id. Used when verifying email,
   * completing onboarding, or exiting impersonation.
   */
  async issueSessionForUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { agency: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found.');
    }
    const payload = {
      sub: user.id,
      tv: user.tokenVersion,
      email: user.email,
      role: user.role,
      agencyId: user.agencyId,
      isVerified: user.isVerified,
      onboardingStatus: user.agency?.onboardingStatus,
    };
    return {
      access_token: await this.jwtService.signAsync(payload),
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        agencyId: user.agencyId,
        isVerified: user.isVerified,
        onboardingStatus: user.agency?.onboardingStatus,
        onboardingCurrentStep: user.agency?.onboardingCurrentStep,
      },
    };
  }

  /**
   * The public demo. A person who is logged in for real keeps that login: pressing "Try the demo" by
   * accident must not throw an agency out of its own work.
   */
  async openDemo(role: 'OWNER' | 'AGENT' | 'RENTER', cookie?: string) {
    if (cookie) {
      const now = await this.jwtService.verifyAsync(cookie).catch(() => null);
      const real = now && !now.demo && (await this.prisma.user.findUnique({ where: { id: now.sub }, select: { tokenVersion: true, closedAt: true } }));
      if (real && !real.closedAt && real.tokenVersion === (now.tv ?? 0)) throw new ConflictException({ code: 'ALREADY_IN', message: 'You are logged in. Log out first to see the demo.' });
    }
    const example = { subdomain: DEMO_SLUG, isDemo: true, deletedAt: null };
    const agency = await this.prisma.agency.findFirst({ where: example, select: { id: true } });
    const user = agency && (await this.prisma.user.findFirst({
      where: { role, closedAt: null, ...(role === 'RENTER' ? { email: DEMO_CLIENT, agencyId: null } : { agency: example }) },
      include: { agency: { select: { onboardingStatus: true } } },
    }));
    if (!agency || !user) throw new NotFoundException({ code: 'NO_DEMO', message: 'The demo is not open.' });
    const day = demoDayKey(today());
    await this.prisma.siteVisit
      .upsert({ where: { agencyId_day: { agencyId: agency.id, day } }, create: { agencyId: agency.id, day, views: 1 }, update: { views: { increment: 1 } } })
      .catch(() => undefined); // The number is nice to have; the visitor comes first.
    return {
      access_token: await this.jwtService.signAsync(
        { sub: user.id, tv: user.tokenVersion, email: user.email, role: user.role, agencyId: user.agencyId, isVerified: true, onboardingStatus: user.agency?.onboardingStatus, demo: true },
        { expiresIn: `${DEMO_HOURS}h` },
      ),
      user: { id: user.id, email: user.email, name: user.name, role: user.role, agencyId: user.agencyId, isVerified: true, onboardingStatus: user.agency?.onboardingStatus },
    };
  }

  /** "Log out everywhere": every phone and computer of this person, also a stolen one. */
  async endAllSessions(userId: string) {
    await this.prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
    forgetSession(userId);
  }

  async login(loginDto: LoginDto, ip = '') {
    const email = loginDto.email.trim().toLowerCase();
    this.wrongPasswords.check(email, ip);
    const user = await this.usersService.findOneByEmail(loginDto.email);
    // The same work for an unknown address, so the answer time does not tell who has an account.
    const isPasswordValid = await bcrypt.compare(loginDto.password, user?.password ?? NOBODY);
    if (!user || !isPasswordValid || user.closedAt) {
      this.wrongPasswords.add(email, ip);
      throw new UnauthorizedException('Invalid credentials');
    }
    this.wrongPasswords.clear(email, ip);

    // A soft-deleted agency's users can no longer operate.
    let agency: any = null;
    if (user.agencyId) {
      agency = await this.prisma.agency.findFirst({
        where: { id: user.agencyId, deletedAt: null },
        select: { id: true, onboardingStatus: true, onboardingCurrentStep: true },
      });
      if (!agency) {
        throw new UnauthorizedException('Invalid credentials');
      }
    }

    if (user.twoStepOn) return { needsCode: true as const, ticket: makeTicket(user.id) };

    const payload = {
      sub: user.id,
      tv: user.tokenVersion,
      email: user.email,
      role: user.role,
      agencyId: user.agencyId,
      isVerified: user.isVerified,
      onboardingStatus: agency?.onboardingStatus,
    };
    return {
      access_token: await this.jwtService.signAsync(payload),
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        agencyId: user.agencyId,
        isVerified: user.isVerified,
        onboardingStatus: agency?.onboardingStatus,
        onboardingCurrentStep: agency?.onboardingCurrentStep,
      },
    };
  }

  async getFreshProfile(userId: string, fallbackUser?: any) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        agency: {
          select: {
            id: true,
            name: true,
            onboardingStatus: true,
            onboardingCurrentStep: true,
          },
        },
        // What this person may do: the site shows only the pages and buttons that work for them.
        memberships: { select: { agencyId: true, capabilities: true } },
      },
    });
    if (!user) {
      return fallbackUser || null;
    }
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      agencyId: user.agencyId,
      agencyName: user.agency?.name,
      isVerified: user.isVerified,
      emailVerifiedAt: user.emailVerifiedAt,
      onboardingStatus:
        user.agency?.onboardingStatus ??
        (user.role === 'OWNER' ? 'NOT_STARTED' : 'COMPLETED'),
      onboardingCurrentStep: user.agency?.onboardingCurrentStep ?? 1,
      capabilities:
        user.memberships?.find((m) => m.agencyId === user.agencyId)?.capabilities ?? [],
      isImpersonated: fallbackUser?.isImpersonated,
      demo: fallbackUser?.demo,
      impersonatorId: fallbackUser?.impersonatorId,
    };
  }

  /**
   * Compliant Account Deletion & Right to be Forgotten (Apple 5.1.1(v) & Google Play Data Safety).
   * Verifies password, prevents deletion if active rentals exist, revokes consent,
   * soft-deletes agency if owner, anonymizes PII, and logs audit record.
   */
  async deleteAccount(userId: string, passwordConfirm: string, reason?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        agency: {
          select: { id: true, name: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.role === 'ROOT_ADMIN') {
      throw new ForbiddenException(
        'Platform administrator accounts cannot be deleted through this endpoint.',
      );
    }

    const isPasswordValid = await bcrypt.compare(
      passwordConfirm,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid password confirmation.');
    }

    // The agency closes only with its last owner. A partner who leaves closes their own account.
    const closesAgency =
      user.role === 'OWNER' &&
      !!user.agencyId &&
      (await this.prisma.user.count({ where: { agencyId: user.agencyId, role: 'OWNER', closedAt: null, id: { not: user.id } } })) === 0;

    // Safety invariant: the last OWNER cannot delete an account while active rentals exist.
    if (closesAgency && user.agencyId) {
      const activeBookingsCount = await this.prisma.booking.count({
        where: {
          agencyId: user.agencyId,
          status: { in: ['APPROVED', 'ACTIVE', 'OVERDUE'] },
        },
      });

      if (activeBookingsCount > 0) {
        throw new BadRequestException(
          `Cannot delete agency account while ${activeBookingsCount} active or confirmed rental(s) exist. Please conclude or cancel existing bookings first.`,
        );
      }
    }

    // Safety invariant: A RENTER cannot delete an account if they currently have an active rental.
    if (user.role === 'RENTER') {
      const activeRentalCount = await this.prisma.booking.count({
        where: {
          renterId: user.id,
          status: { in: ['ACTIVE', 'OVERDUE'] },
        },
      });

      if (activeRentalCount > 0) {
        throw new BadRequestException(
          'Cannot delete account while you have an ongoing vehicle rental. Please return the vehicle first.',
        );
      }
    }

    // The photos of the papers are files: the rows below do not take them away.
    const papers = await this.prisma.renterDocument.findMany({
      where: { ownerUserId: user.id },
      select: { storagePath: true },
    });

    // Execute atomic deletion & data scrubbing
    await this.prisma.$transaction(async (tx) => {
      // 1. Remove ephemeral email tokens
      await tx.emailVerificationToken.deleteMany({
        where: { userId: user.id },
      });

      // 2. Revoke all active consent grants
      await tx.consentGrant.updateMany({
        where: { grantorUserId: user.id },
        data: { status: 'REVOKED' },
      });

      // 3. Remove renter uploaded documents if any
      await tx.renterDocument.deleteMany({
        where: { ownerUserId: user.id },
      });

      // The numbers of their papers go, and the agencies keep their own books without the account.
      await tx.clientProfile?.deleteMany({ where: { userId: user.id } });
      await tx.customer?.updateMany({ where: { userId: user.id }, data: { userId: null } });

      // 4. Soft-delete the agency with its last OWNER; else this person only leaves the team
      if (user.agencyId && !closesAgency) {
        await tx.agencyMembership.deleteMany({ where: { userId: user.id, agencyId: user.agencyId } });
      }
      if (closesAgency && user.agencyId) {
        await tx.agency.update({
          where: { id: user.agencyId },
          data: {
            deletedAt: new Date(),
            status: 'SUSPENDED',
          },
        });
      }

      // 5. If agencyId exists, log the audit record
      if (user.agencyId && this.auditLogs) {
        await this.auditLogs.log(
          user.agencyId,
          user.id,
          'USER_ACCOUNT_DELETED',
          'USER',
          user.id,
          { role: user.role, reason },
          { status: 'DELETED_AND_SCRUBBED' },
        );
      }

      // 6. Scrub personal PII from User record while preserving relational integrity
      // for forensic/accounting records
      const scrubbedEmail = `deleted_${user.id}_${Date.now()}@anonymized.carhub`;
      const randomizedPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);

      await tx.user.update({
        where: { id: user.id },
        data: {
          name: 'Utilisateur Supprimé',
          email: scrubbedEmail,
          password: randomizedPassword,
          qrHash: null,
          isVerified: false,
          emailVerifiedAt: null,
          tokenVersion: { increment: 1 },
          closedAt: new Date(),
        },
      });
    });
    forgetSession(user.id);
    for (const { storagePath } of papers) {
      if (!storagePath) continue;
      // The storage writes its own errors in the log; the account is closed in any case.
      await this.files?.remove(storagePath).catch(() => undefined);
    }

    return {
      success: true,
      message: 'Account successfully deleted and personal data scrubbed in compliance with privacy regulations.',
    };
  }
}
