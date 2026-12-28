import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { EmailService } from '../email/email.service';
import { renderEmail } from '../email/layout';
import { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 86_400_000;
/** The free email service allows about 100 emails a day. Clients come first. */
const ALARMS_A_DAY = 5;
/** Someone who sends nonsense must not fill the database. */
const MAX_KINDS = 500;

export interface Problem {
  source: 'SERVER' | 'SCREEN' | 'BACKUP';
  /** The address pattern, never the address: it can hold a private link. */
  place: string;
  message: string;
  details?: string;
}

/** Errors can repeat what a client typed. Names of fields stay, values go. */
export function clean(text: string): string {
  return text
    .replace(/[^\s@"'<>()/\\]+@[^\s@"'<>()/\\]+\.[a-z]{2,}/gi, '[email]')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '[id]')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]')
    .replace(/\b[\w-]{32,}\b/g, '[token]')
    .replace(/\+?\d[\d ]{6,}\d/g, '[number]')
    .replace(/(postgres(ql)?:\/\/)\S+/gi, '$1[hidden]');
}

/** A Prisma error prints the whole request with its values; only its last line says what is wrong. */
function sentence(error: Error): string {
  const lines = error.message.split('\n').map((l) => l.trim()).filter(Boolean);
  const text = error.name.startsWith('PrismaClient') ? lines.at(-1) : lines[0];
  return clean(`${error.name}: ${text ?? ''}`).slice(0, 300);
}

/** Keeps the problems in one short list, and writes to the CarHub team when the server has a new one. */
@Injectable()
export class ErrorsService {
  private readonly logger = new Logger(ErrorsService.name);
  private lastDbAlarm = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
  ) {}

  fromError(place: string, error: unknown): Problem {
    const e = error instanceof Error ? error : new Error(String(error));
    const stack = (e.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 8).map((l) => l.trim()).join('\n');
    return { source: 'SERVER', place, message: sentence(e), details: clean(stack) };
  }

  /** Never throws: an alarm that breaks something is worse than no alarm. */
  async note(problem: Problem): Promise<void> {
    const { source, place, message, details } = problem;
    const key = createHash('sha256').update(`${source}|${place}|${message.replace(/\d+/g, '0')}`).digest('hex').slice(0, 40);
    try {
      const now = new Date();
      const known = await this.prisma.errorEvent.findUnique({ where: { key } });
      if (!known && (await this.prisma.errorEvent.count()) >= MAX_KINDS) return;
      const row = await this.prisma.errorEvent.upsert({
        where: { key },
        create: { key, source, place: place.slice(0, 200), message: message.slice(0, 300), details: details?.slice(0, 2000) },
        // It came back: it is not solved.
        update: { count: { increment: 1 }, lastAt: now, solvedAt: null, details: details?.slice(0, 2000) },
      });
      if (source === 'SCREEN') return; // They wait for the morning email.
      const yesterday = new Date(now.getTime() - DAY_MS);
      if (row.mailedAt && row.mailedAt > yesterday) return;
      if ((await this.prisma.errorEvent.count({ where: { mailedAt: { gt: yesterday } } })) >= ALARMS_A_DAY) return;
      // One server takes the alarm; the others see that it is taken.
      const mine = await this.prisma.errorEvent.updateMany({ where: { id: row.id, mailedAt: row.mailedAt }, data: { mailedAt: now } });
      if (mine.count) await this.mail('A problem on CarHub', ['The server had a problem. The person saw an error message.'], [['Where', place], ['What', message], ['How often', String(row.count)]]).catch((err) => this.logger.error(`The alarm email did not leave: ${(err as Error).message}`));
    } catch (err) {
      this.logger.error(`Could not save a problem: ${(err as Error).message}`);
      // No database: this is the biggest problem of all. Say it once an hour.
      if (Date.now() - this.lastDbAlarm < 3_600_000) return;
      this.lastDbAlarm = Date.now();
      await this.mail('CarHub cannot reach its database', ['The site is open but nothing can be read or saved.', 'Open Supabase first. A free database goes to sleep after one week without visits; press “Restore” to wake it.'], [['Where', place], ['What', message]]).catch(() => undefined);
    }
  }

  /** Every morning: what broke on the screens since yesterday, in one email. Nothing new, no email. */
  async morning(): Promise<number> {
    const since = new Date(Date.now() - DAY_MS);
    const rows = await this.prisma.errorEvent.findMany({ where: { source: 'SCREEN', lastAt: { gt: since }, solvedAt: null, OR: [{ mailedAt: null }, { mailedAt: { lt: new Date(Date.now() - 7 * DAY_MS) } }] }, orderBy: { count: 'desc' }, take: 10 });
    if (!rows.length) return 0;
    await this.prisma.errorEvent.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { mailedAt: new Date() } });
    await this.mail('Pages that did not work yesterday', ['Some people saw a page that did not open.'], rows.map((r) => [`${r.place} (${r.count})`, r.message]));
    return rows.length;
  }

  list() {
    return this.prisma.errorEvent.findMany({ orderBy: [{ solvedAt: { sort: 'desc', nulls: 'first' } }, { lastAt: 'desc' }], take: 100 });
  }
  async solve(id: string) {
    await this.prisma.errorEvent.updateMany({ where: { id }, data: { solvedAt: new Date() } });
    return { ok: true };
  }
  /** Solved problems leave after 30 days, old ones that never came back after 90. */
  async tidy() {
    const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
    await this.prisma.errorEvent.deleteMany({ where: { OR: [{ solvedAt: { lt: ago(30) } }, { lastAt: { lt: ago(90) } }] } });
  }

  private async mail(title: string, lines: string[], facts: [string, string][]) {
    const site = (process.env.PUBLIC_APP_URL || 'http://localhost:3002').replace(/\/$/, '');
    await this.email.send(process.env.ALARM_EMAIL || 'support@carhub.codes', renderEmail('en', { subject: `CarHub: ${title}`, title, lines, facts, button: 'See all problems', link: `${site}/admin/safety`, footer: 'You get this email because you run CarHub. At most 5 a day.' }));
  }
}
