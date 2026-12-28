import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { Fresh } from '@/components/Fresh';
import { MarketHome } from '@/components/market/MarketHome';
import { translate } from '@/i18n/dictionary';
import { cityName, fill, type MarketResult } from '@/lib/site';
import { madeNow, one, origin, read } from '@/lib/site-server';

type Search = Promise<Record<string, string | string[] | undefined>>;
const KEYS = ['city', 'from', 'to', 'type', 'gearbox', 'fuel', 'maxPrice', 'sort', 'page'] as const;

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const locale = await getLocale();
  const city = one((await searchParams).city);
  const title = city ? fill(translate('Rent a car in {city}', locale), { city: cityName(city, locale) }) : translate('Rent a car anywhere in Morocco', locale);
  const description = translate('See the free cars of all agencies. Ask for one in a minute, without an account.', locale);
  const site = await origin();
  return {
    title: `${title} | CarHub`,
    description,
    alternates: { canonical: `${site}/cars${city ? `?city=${encodeURIComponent(city)}` : ''}` },
    openGraph: { title, description, url: `${site}/cars`, siteName: 'CarHub', type: 'website', images: [`${site}/img/car-street.webp`] },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function Page({ searchParams }: { searchParams: Search }) {
  const search = await searchParams;
  const query = Object.fromEntries(KEYS.map((k) => [k, one(search[k])]));
  const result =
    (await read<MarketResult>('/public/market', query)) ??
    // One filter in the address was wrong: show the marketplace without filters.
    (await read<MarketResult>('/public/market'));
  if (!result) throw new Error('The marketplace did not answer');
  return (
    <>
      <Fresh madeAt={madeNow()} />
      <MarketHome result={result} />
    </>
  );
}
