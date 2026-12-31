import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { EmailService } from '../email/email.service';
import { renderEmail } from '../email/layout';
import type { EmailLocale } from '../email/verification-email';
import { PrismaService } from '../prisma/prisma.service';
import { isRealAddress } from '../reminders/reminders.service';
import { hashEmergencyCode, lockText, matchCode, newEmergencyCodes, newSecret, openText } from './two-step';

const MAX_WRONG = 5;
const WAIT_MS = 15 * 60_000;

/** The second step at login: a code from the phone, after the password. */
@Injectable()
export class TwoStepService {
  private readonly logger = new Logger(TwoStepService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
  ) {}

  private find(userId: string) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
  }

  async status(userId: string) {
    const user = await this.find(userId);
    return { on: user.twoStepOn, codesLeft: user.twoStepCodes.length };
  }

  /** Step 1: a new secret for the app on the phone. Nothing changes at login yet. */
  async start(userId: string, password: string) {
    const user = await this.find(userId);
    if (user.twoStepOn) throw new ConflictException('The second step is already on.');
    await this.assertPassword(user.password, password);
    const secret = newSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { twoStepSecret: lockText(secret), twoStepLast: null, twoStepFails: 0, twoStepWait: null } });
    return { secret, link: `otpauth://totp/${encodeURIComponent(`CarHub:${user.email}`)}?secret=${secret}&issuer=CarHub` };
  }

  /** Step 2: the first code proves that the phone works. The emergency codes are shown one time. */
  async confirm(userId: string, code: string, locale: EmailLocale) {
    const user = await this.find(userId);
    if (user.twoStepOn) throw new ConflictException('The second step is already on.');
    if (!user.twoStepSecret) throw new BadRequestException('Start again.');
    const step = matchCode(openText(user.twoStepSecret), code, null);
    if (step === null) throw new BadRequestException('This code is not right.');
    const codes = newEmergencyCodes();
    await this.prisma.user.update({ where: { id: userId }, data: { twoStepOn: true, twoStepLast: step, twoStepCodes: codes.map(hashEmergencyCode) } });
    await this.tell(user, 'on', locale);
    return { codes };
  }

  async off(userId: string, password: string, locale: EmailLocale) {
    const user = await this.find(userId);
    await this.assertPassword(user.password, password);
    await this.prisma.user.update({ where: { id: userId }, data: { twoStepOn: false, twoStepSecret: null, twoStepCodes: [], twoStepLast: null, twoStepFails: 0, twoStepWait: null } });
    if (user.twoStepOn) await this.tell(user, 'off', locale);
    return { on: false };
  }

  /** At login. A code of the app, or one emergency code when the phone is lost. */
  async check(userId: string, code: string, locale: EmailLocale): Promise<void> {
    const user = await this.find(userId);
    if (!user.twoStepOn || !user.twoStepSecret) return;
    if (user.twoStepWait && user.twoStepWait > new Date()) throw new HttpException({ code: 'WAIT_15', message: 'Too many wrong codes. Wait 15 minutes.' }, 429);

    const digits = code.replace(/\s/g, '');
    if (/^\d{6}$/.test(digits)) {
      const step = matchCode(openText(user.twoStepSecret), digits, user.twoStepLast);
      // The condition on twoStepLast stops two logins with the same code at the same moment.
      if (step !== null) {
        const { count } = await this.prisma.user.updateMany({ where: { id: userId, OR: [{ twoStepLast: null }, { twoStepLast: { lt: step } }] }, data: { twoStepLast: step, twoStepFails: 0, twoStepWait: null } });
        if (count) return;
      }
    } else {
      const hash = hashEmergencyCode(code);
      if (user.twoStepCodes.includes(hash)) {
        const rest = user.twoStepCodes.filter((c) => c !== hash);
        const { count } = await this.prisma.user.updateMany({ where: { id: userId, twoStepCodes: { has: hash } }, data: { twoStepCodes: rest, twoStepFails: 0, twoStepWait: null } });
        if (count) return;
      }
    }
    const { twoStepFails } = await this.prisma.user.update({ where: { id: userId }, data: { twoStepFails: { increment: 1 } }, select: { twoStepFails: true } });
    if (twoStepFails >= MAX_WRONG) {
      await this.prisma.user.update({ where: { id: userId }, data: { twoStepFails: 0, twoStepWait: new Date(Date.now() + WAIT_MS) } });
      await this.tell(user, 'wrong', locale);
    }
    throw new UnauthorizedException('This code is not right.');
  }

  private async assertPassword(hash: string, password: string) {
    if (!(await bcrypt.compare(password, hash))) throw new ForbiddenException('The password is not right.');
  }

  /** Nobody touches this lock in silence. */
  private async tell(user: { email: string }, what: 'on' | 'off' | 'wrong', locale: EmailLocale) {
    if (!isRealAddress(user.email)) return;
    const words = {
      en: {
        on: ['The second step at login is on', 'From now on, CarHub asks for a code from your phone after your password.'],
        off: ['The second step at login is off', 'CarHub does not ask for a code from your phone any more.'],
        wrong: ['Someone typed 5 wrong codes', 'Your password was right, but the code from the phone was wrong 5 times. We closed the door for 15 minutes.'],
        button: 'Open CarHub',
        footer: 'Was it not you? Change your password now and write to support@carhub.codes.',
      },
      fr: {
        on: ['La deuxième étape de connexion est active', 'Maintenant, CarHub demande un code de votre téléphone après votre mot de passe.'],
        off: ['La deuxième étape de connexion est désactivée', 'CarHub ne demande plus de code de votre téléphone.'],
        wrong: ['Quelqu’un a écrit 5 mauvais codes', 'Votre mot de passe était bon, mais le code du téléphone était faux 5 fois. Nous avons fermé la porte pendant 15 minutes.'],
        button: 'Ouvrir CarHub',
        footer: 'Ce n’était pas vous ? Changez votre mot de passe maintenant et écrivez à support@carhub.codes.',
      },
      ar: {
        on: ['الخطوة الثانية عند الدخول مفعلة', 'من الآن، يطلب CarHub رمزًا من هاتفك بعد كلمة السر.'],
        off: ['تم إيقاف الخطوة الثانية عند الدخول', 'لم يعد CarHub يطلب رمزًا من هاتفك.'],
        wrong: ['شخص ما كتب 5 رموز خاطئة', 'كلمة السر كانت صحيحة، لكن رمز الهاتف كان خاطئًا 5 مرات. أغلقنا الباب لمدة 15 دقيقة.'],
        button: 'فتح CarHub',
        footer: 'لم تكن أنت؟ غيّر كلمة السر الآن وراسل support@carhub.codes.',
      },
    }[locale];
    const [title, line] = words[what];
    try {
      const site = (process.env.PUBLIC_APP_URL || 'http://localhost:3002').replace(/\/$/, '');
      await this.email.send(user.email, renderEmail(locale, { subject: title, title, lines: [line], button: words.button, link: `${site}/${what === 'wrong' ? 'forgot-password' : 'login'}`, footer: words.footer }));
    } catch (err) {
      this.logger.error(`Could not announce the second step: ${(err as Error).message}`);
    }
  }
}
