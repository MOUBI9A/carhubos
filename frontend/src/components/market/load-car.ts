import 'server-only';
import { cache } from 'react';
import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { translate } from '@/i18n/dictionary';
import { cityName, fill, type CarPageData, type MarketCar, type MarketResult } from '@/lib/site';
import { one, origin, read } from '@/lib/site-server';

export type Search = Promise<Record<string, string | string[] | undefined>>;

const getCar = cache((id: string, from?: string, to?: string) => read<CarPageData>(`/public/market/cars/${encodeURIComponent(id)}`, { from, to }));

/** The car and other free cars of the same agency. `slug` = only when the car belongs to this agency. */
export async function loadCar(id: string, search: Awaited<Search>, slug?: string): Promise<{ car: CarPageData; more: MarketCar[] } | null> {
  const car = await getCar(id, one(search.from), one(search.to));
  if (!car || (slug && car.agency.slug !== slug)) return null;
  const others = await read<MarketResult>(`/public/sites/${car.agency.slug}/cars`, { from: car.from, to: car.to }).catch(() => null);
  const items = (others?.items ?? []).filter((c) => c.id !== car.id);
  // The same kind of car first, then the closest price.
  const far = (c: MarketCar) => (c.category === car.category ? 0 : 1e6) + Math.abs(c.pricePerDay - car.pricePerDay);
  return { car, more: items.sort((a, b) => far(a) - far(b)).slice(0, 3) };
}

/** What WhatsApp, Facebook and Google show for a car. */
export async function carMetadata(id: string, slug?: string): Promise<Metadata> {
  const car = await getCar(id).catch(() => null);
  if (!car || (slug && car.agency.slug !== slug)) return {};
  const locale = await getLocale();
  const name = `${car.brand} ${car.model} ${car.year}`;
  const title = `${name}, ${car.pricePerDay} MAD`;
  const description = fill(translate('Rent this car from {agency} in {city}. {price} MAD per day.', locale), { agency: car.agency.name, city: cityName(car.agency.city, locale), price: car.pricePerDay });
  const site = await origin();
  return {
    title: `${title} | ${slug ? car.agency.name : 'CarHub'}`,
    description,
    alternates: { canonical: `${site}/cars/${car.id}` },
    ...(car.agency.isDemo ? { robots: { index: false } } : {}),
    openGraph: { title, description, siteName: slug ? car.agency.name : 'CarHub', type: 'website', url: slug ? `${site}/agency/${slug}/${car.id}` : `${site}/cars/${car.id}`, images: car.photos.slice(0, 1) },
    twitter: { card: 'summary_large_image' },
  };
}
