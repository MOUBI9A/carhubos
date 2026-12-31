import 'server-only';
import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { translate } from '@/i18n/dictionary';
import { origin } from '@/lib/site-server';

/** Title, words for Google and the picture WhatsApp shows with the link. */
export async function pageMeta(path: string, title: string, description: string): Promise<Metadata> {
  const locale = await getLocale();
  const site = await origin();
  const words = { title: title.startsWith('CarHub') ? translate(title, locale) : `${translate(title, locale)} | CarHub`, description: translate(description, locale) };
  return {
    ...words,
    alternates: { canonical: `${site}${path}` },
    openGraph: { ...words, url: `${site}${path}`, siteName: 'CarHub', type: 'website', locale: { fr: 'fr_MA', ar: 'ar_MA', en: 'en_US' }[locale], images: [{ url: `${site}/img/share-${locale}.jpg`, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image' },
  };
}
