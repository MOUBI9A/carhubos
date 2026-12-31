import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TransactionalEmailProvider, EmailSendResult } from './email.interface';
import { ResendEmailProvider } from './providers/resend-email.provider';
import { DevelopmentEmailProvider } from './providers/development-email.provider';
import { buildResetEmail, buildVerificationEmail, type EmailLocale } from './verification-email';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private provider: TransactionalEmailProvider;
  private lastDevVerificationLink: string | null = null;

  constructor(private configService: ConfigService) {
    const resendKey = this.configService.get<string>('RESEND_API_KEY');
    const isProd = this.configService.get<string>('NODE_ENV') === 'production';

    if (resendKey) {
      this.provider = new ResendEmailProvider(resendKey);
      this.logger.log('Active transactional email provider: Resend');
    } else {
      this.provider = new DevelopmentEmailProvider(isProd);
      if (isProd) {
        this.logger.warn(
          'No production email provider (RESEND_API_KEY) found. Outgoing email will fail closed.',
        );
      } else {
        this.logger.log('Active transactional email provider: Development Mock');
      }
    }
  }

  /**
   * Helper for tests or external configuration inspection.
   */
  getProviderName(): string {
    return this.provider.name;
  }

  getLastDevVerificationLink(): string | null {
    return this.lastDevVerificationLink;
  }

  /**
   * Formats and dispatches a verification link to a freshly signed-up user.
   */
  async sendVerificationEmail(
    email: string,
    name: string,
    token: string,
    locale: EmailLocale = 'fr',
    forClient = false,
  ): Promise<EmailSendResult> {
    const publicAppUrl =
      this.configService.get<string>('PUBLIC_APP_URL') ||
      'http://localhost:3002';
    const verificationUrl = `${publicAppUrl}/verify-email?token=${token}`;

    if (process.env.NODE_ENV !== 'production') {
      this.lastDevVerificationLink = verificationUrl;
    }

    const { subject, html, text } = buildVerificationEmail(
      name,
      verificationUrl,
      locale,
      forClient,
    );

    return this.provider.sendEmail({
      to: email,
      subject,
      html,
      text,
    });
  }

  /** Sends a message that is already written. */
  send(to: string, mail: { subject: string; html: string; text: string; stop?: string; replyTo?: string }): Promise<EmailSendResult> {
    return this.provider.sendEmail({ to, ...mail });
  }

  /** The "I forgot my password" mail. */
  async sendPasswordResetEmail(
    email: string,
    name: string,
    token: string,
    locale: EmailLocale = 'fr',
  ): Promise<EmailSendResult> {
    const publicAppUrl =
      this.configService.get<string>('PUBLIC_APP_URL') || 'http://localhost:3002';
    const url = `${publicAppUrl}/reset-password?token=${token}`;
    if (process.env.NODE_ENV !== 'production') this.lastDevVerificationLink = url;
    return this.provider.sendEmail({ to: email, ...buildResetEmail(name, url, locale) });
  }
}
