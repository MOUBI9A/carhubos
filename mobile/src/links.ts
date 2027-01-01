/** The first page: the own pages of somebody who is logged in, else the login. */
export const HOME = 'https://www.carhub.codes/?app=1';

/** Pages of CarHub and of the agencies (name.carhub.codes) stay in the app. The rest opens in its own app: WhatsApp, maps, mail, phone. */
export function isOurs(url: string): boolean {
  const m = /^https:\/\/([a-z0-9.-]+)(?::443)?(?:[/?#]|$)/i.exec(url);
  const host = m?.[1].toLowerCase();
  return host === 'carhub.codes' || !!host?.endsWith('.carhub.codes');
}

/** Only these may leave the app. Never javascript:, file: or intent: addresses. */
export const mayOpenOutside = (url: string) => /^(https?|tel|mailto|sms|whatsapp|geo):/i.test(url);

/** A file name that every phone accepts. */
export function safeName(name: unknown): string {
  const clean = String(name ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/^\.+/, '').trim().slice(-80);
  return clean || 'carhub';
}
