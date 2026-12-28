import type { Request } from 'express';

/**
 * The address of the visitor. Between the visitor and this server stands the hosting, so the
 * connection itself always comes from the hosting. Vercel writes the real address in these headers
 * and removes what a visitor wrote there. Anywhere else the headers are not trusted.
 */
export function visitorIp(req: Pick<Request, 'headers' | 'ip'>): string {
  if (process.env.VERCEL || process.env.BEHIND_PROXY === '1') {
    for (const name of ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for']) {
      const value = req.headers[name];
      const first = (Array.isArray(value) ? value[0] : value)?.split(',')[0].trim();
      if (first) return first;
    }
  }
  return req.ip ?? '';
}
