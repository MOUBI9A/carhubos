import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { whatsappNumber } from '../common/whatsapp';
import { EmailService } from '../email/email.service';
import { renderEmail } from '../email/layout';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';

/** One visitor is already held by the controller; this only keeps the database from being filled by many machines. */
const MESSAGES_A_DAY = 1000;
/** After this many the messages are kept in CarHub only, so other emails still go out. */
const EMAILS_A_DAY = 20;

export interface ContactMessage {
  name: string;
  agency?: string;
  phone?: string;
  email?: string;
  message?: string;
  locale?: string;
  website?: string;
}

const LANGUAGE: Record<string, string> = { fr: 'French', ar: 'Arabic', en: 'English' };
const clean = (value?: string) => value?.split('\u0000').join('').trim() ?? '';
const oneLine = (value?: string) => clean(value).replace(/\s+/g, ' ');

/** A visitor of the first page writes to CarHub. It is kept first, then the team hears about it. */
@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    @Optional() private readonly push?: PushService,
  ) {}

  async write(m: ContactMessage) {
    if (clean(m.website)) return { sent: true }; // A program, not a person.
    const [name, agency, phone, email] = [m.name, m.agency, m.phone, m.email].map(oneLine);
    if (name.length < 2) throw new BadRequestException('Write your name.');
    if (!phone && !email) throw new BadRequestException('Leave a phone number or an email, so we can answer.');
    const today = await this.prisma.feedback.count({ where: { page: '/landing', userId: null, demo: false, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
    if (today >= MESSAGES_A_DAY) throw new BadRequestException('Too many messages today. Please write to us on WhatsApp.');

    const facts: [string, string][] = [['Name', name], ['Agency', agency], ['Phone', phone], ['Email', email], ['Language', LANGUAGE[m.locale ?? ''] ?? '']];
    const known = facts.filter(([, value]) => value);
    const words = clean(m.message).slice(0, 1000);
    const saved = await this.prisma.feedback.create({
      data: { text: [known.map(([key, value]) => `${key}: ${value}`).join('\n'), words].filter(Boolean).join('\n\n'), page: '/landing' },
      select: { id: true },
    });

    // From here the message is safe: a problem with the bell or the email never reaches the visitor.
    const who = agency ? `${name}, ${agency}` : name;
    const team = await this.prisma.user.findMany({ where: { role: 'ROOT_ADMIN', closedAt: null }, select: { id: true } });
    await tell(this.prisma, this.push, team.map((t) => t.id), { type: 'FEEDBACK', title: 'An agency wrote to you', body: who.slice(0, 120), relatedType: 'Feedback', relatedId: saved.id }).catch(() => undefined);
    if (today < EMAILS_A_DAY) {
      const whatsapp = whatsappNumber(phone);
      const mail = renderEmail('en', {
        subject: `CarHub: ${who.slice(0, 120)} wrote to you`,
        title: 'A new message from the first page',
        lines: [words || 'No message, only the details below.'],
        facts: known,
        button: whatsapp ? 'Answer on WhatsApp' : email ? 'Answer by email' : 'Call',
        link: whatsapp ? `https://wa.me/${whatsapp}` : email ? `mailto:${email}` : `tel:${phone.replace(/[^\d+]/g, '')}`,
        footer: 'It is also in CarHub: Admin, Messages from agencies. The first answer often wins the client.',
      });
      const out = await this.email.send(process.env.ALARM_EMAIL || 'support@carhub.codes', { ...mail, ...(email ? { replyTo: email } : {}) }).catch(() => ({ success: false }));
      if (!out.success) this.logger.warn('A message from the first page was kept, but its email did not go out.');
    }
    return { sent: true };
  }
}
