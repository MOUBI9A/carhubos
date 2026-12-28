import 'server-only';
import { cookies, headers } from 'next/headers';
import { origin } from '@/lib/site-server';

/** The phone must never wait long for this: when the answer is late, the page asks for it itself, as before. */
const PATIENCE = 1_500;

/**
 * Something only this person may see, read with their own session while the page is written.
 * Only when a page is opened (typed, reloaded, pressed from outside). When somebody moves inside the
 * app the browser has the data already, so nothing is asked and nothing waits.
 */
export async function readMine<T>(path: string): Promise<T | null> {
  if ((await headers()).get('sec-fetch-dest') !== 'document') return null;
  const session = (await cookies()).get('infinity_token')?.value;
  if (!session) return null;
  try {
    const base = process.env.NEXT_PUBLIC_API_URL || `${await origin()}/api`;
    const res = await fetch(`${base}${path}`, { cache: 'no-store', headers: { cookie: `infinity_token=${session}`, accept: 'application/json' }, signal: AbortSignal.timeout(PATIENCE) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}
