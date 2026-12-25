import type { MetadataRoute } from 'next';
import { getLocale } from 'next-intl/server';
import { dirForLocale, type Locale } from '@/i18n/config';
import { translate } from '@/i18n/dictionary';
import { agencyAtThisAddress, read } from '@/lib/site-server';

/** What the phone needs to install CarHub like an app, with its own icon and without the browser bar. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const locale = (await getLocale()) as Locale;
  const home = await agencyAtThisAddress();
  if (home) {
    // Somebody who keeps the website of an agency on the phone keeps the agency, not CarHub.
    const site = await read<{ name: string; logoUrl: string | null }>(`/public/sites/${home.slug}`).catch(() => null);
    return { id: '/', name: site?.name ?? home.slug, short_name: site?.name ?? home.slug, lang: locale, dir: dirForLocale(locale), start_url: '/', scope: '/', display: 'browser', icons: site?.logoUrl ? [{ src: site.logoUrl, sizes: 'any' }] : [] };
  }
  const t = (text: string) => translate(text, locale);
  return {
    id: '/',
    name: 'CarHub',
    short_name: 'CarHub',
    description: t('Bookings, cars and clients of your rental agency.'),
    lang: locale,
    dir: dirForLocale(locale),
    start_url: '/?app=1',
    scope: '/',
    display: 'standalone',
    background_color: '#f3f3f9',
    theme_color: '#6a3cc8',
    icons: [
      { src: '/app/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/app/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: t('New booking'), url: '/dashboard/bookings?new=1' },
      { name: t('Website requests'), url: '/dashboard/requests' },
    ],
  };
}
