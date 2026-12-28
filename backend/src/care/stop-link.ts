import { createHmac, timingSafeEqual } from 'crypto';

const sign = (customerId: string) => createHmac('sha256', process.env.JWT_SECRET as string).update(`client-offers:${customerId}`).digest('hex').slice(0, 40);

/** The link in every wish and offer: "yes or no to messages of this agency". It never ends, like the right to say no. */
export const offersKey = (customerId: string) => `${customerId}_${sign(customerId)}`;

export function readOffersKey(key: string): string | null {
  const [, id, given] = /^([\w-]{1,64})_([0-9a-f]{40})$/.exec(key) ?? [];
  if (!id) return null;
  return timingSafeEqual(Buffer.from(sign(id)), Buffer.from(given)) ? id : null;
}
