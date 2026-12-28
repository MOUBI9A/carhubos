import { createHmac, timingSafeEqual } from 'crypto';
import { phoneKey } from '../common/phone';

const DAY_MS = 86_400_000;
const LINK_DAYS = 60;

export interface LinkedClient {
  id: string;
  phone: string;
}

/** The phone is part of the signature: when the agency corrects a wrong number, the link it sent there dies. */
const sign = (c: LinkedClient, day: number) =>
  createHmac('sha256', process.env.JWT_SECRET as string)
    .update(`client-space:${c.id}:${day}:${phoneKey(c.phone)}`)
    .digest('hex')
    .slice(0, 40);

/** The key in the link "/my/<key>" that an agency sends to its own client. It is not saved anywhere. */
export function linkKey(c: LinkedClient, now = Date.now()): string {
  const day = Math.floor(now / DAY_MS) + LINK_DAYS;
  return `${c.id}_${day.toString(36)}_${sign(c, day)}`;
}

/** Which client is this link about? Only a look at the text; `linkIsGood` must follow. */
export function clientIdOf(key: string): string | null {
  return /^([\w-]{1,64})_[0-9a-z]{3,6}_[0-9a-f]{40}$/.exec(key)?.[1] ?? null;
}

export function linkIsGood(key: string, c: LinkedClient, now = Date.now()): boolean {
  const [day36, given] = key.split('_').slice(-2);
  const day = parseInt(day36, 36);
  if (!Number.isFinite(day) || day < Math.floor(now / DAY_MS)) return false;
  const right = Buffer.from(sign(c, day));
  const got = Buffer.from(given ?? '');
  return right.length === got.length && timingSafeEqual(right, got);
}
