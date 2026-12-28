import { phoneKey } from './phone';

/** The number WhatsApp wants: country code first, no "+". A Moroccan number may be written without it. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const key = phoneKey(phone ?? '');
  if (/^[5-8]\d{8}$/.test(key)) return `212${key}`;
  return key.length >= 10 ? key : null;
}
