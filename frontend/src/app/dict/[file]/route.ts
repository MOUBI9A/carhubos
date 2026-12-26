import { isLocale } from '@/i18n/config';
import { fillTexts } from '@/i18n/dict-server';
import { shelf } from '@/i18n/store';

/**
 * The short texts of one language (/dict/fr.js). The browser keeps the file for a year;
 * when a text changes, the pages ask with another "v" and get the new one.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const locale = (await params).file.replace(/\.js$/, '');
  if (!isLocale(locale)) return new Response('', { status: 404 });
  const version = fillTexts();
  const body = `(globalThis.__CARHUB_TEXTS||(globalThis.__CARHUB_TEXTS={}))[${JSON.stringify(locale)}]=${JSON.stringify(shelf()[locale])};globalThis.__CARHUB_TEXTS_V=${JSON.stringify(version)};`;
  return new Response(body, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable' } });
}
