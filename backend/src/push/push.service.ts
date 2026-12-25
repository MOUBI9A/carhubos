import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { toEmailLocale } from '../email/verification-email';
import { PrismaService } from '../prisma/prisma.service';
import { phoneText, type PushMessage } from './push-text';
import { deliver, isPushService, makeKeys, type PushKeys } from './web-push';

const KEY = 'web-push';
const CONTACT = 'mailto:support@carhub.codes';
/** Phones of one person; the oldest leaves when a new one comes. */
const MAX_DEVICES = 8;

/** Sends the bell messages to the phones and computers that said yes. */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private keys: PushKeys | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async publicKey(): Promise<string> {
    return (await this.serverKeys()).publicKey;
  }

  async add(userId: string, d: { endpoint: string; p256dh: string; auth: string; locale?: string }) {
    if (!isPushService(d.endpoint)) throw new BadRequestException('This browser cannot receive alerts.');
    if (Buffer.from(d.p256dh, 'base64url').length !== 65 || Buffer.from(d.auth, 'base64url').length !== 16) {
      throw new BadRequestException('This browser cannot receive alerts.');
    }
    const data = { userId, p256dh: d.p256dh, auth: d.auth, locale: toEmailLocale(d.locale) };
    // A phone that changes hands belongs to the person who is logged in now.
    await this.prisma.pushDevice.upsert({ where: { endpoint: d.endpoint }, create: { endpoint: d.endpoint, ...data }, update: data });
    const old = await this.prisma.pushDevice.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, skip: MAX_DEVICES, select: { id: true } });
    if (old.length) await this.prisma.pushDevice.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
    return { ok: true };
  }

  async remove(userId: string, endpoint: string) {
    await this.prisma.pushDevice.deleteMany({ where: { userId, endpoint } });
    return { ok: true };
  }

  /** Never throws and never waits long: the message is already in the bell. Returns how many phones took it. */
  async send(userIds: string[], message: PushMessage): Promise<number> {
    try {
      const devices = userIds.length ? await this.prisma.pushDevice.findMany({ where: { userId: { in: userIds } }, take: 200 }) : [];
      if (!devices.length) return 0;
      const keys = await this.serverKeys();
      const gone: string[] = [];
      const answers = await Promise.allSettled(
        devices.map(async (d) => {
          const status = await deliver(d, phoneText(message, toEmailLocale(d.locale)), keys, CONTACT);
          if (status === 404 || status === 410) gone.push(d.id);
          else if (status >= 300) this.logger.warn(`Push service ${new URL(d.endpoint).hostname} answered ${status}`);
          return status < 300;
        }),
      );
      if (gone.length) await this.prisma.pushDevice.deleteMany({ where: { id: { in: gone } } });
      return answers.filter((a) => a.status === 'fulfilled' && a.value).length;
    } catch (err) {
      this.logger.error(`Phone alerts failed: ${(err as Error).message}`);
      return 0;
    }
  }

  /** Made one time by the server itself and kept in the database: nobody has to copy a secret. */
  private async serverKeys(): Promise<PushKeys> {
    if (this.keys) return this.keys;
    let row = await this.prisma.serverKey.findUnique({ where: { name: KEY } });
    if (!row) {
      await this.prisma.serverKey.createMany({ data: [{ name: KEY, value: JSON.stringify(makeKeys()) }], skipDuplicates: true });
      row = await this.prisma.serverKey.findUniqueOrThrow({ where: { name: KEY } });
    }
    this.keys = JSON.parse(row.value) as PushKeys;
    return this.keys;
  }
}
