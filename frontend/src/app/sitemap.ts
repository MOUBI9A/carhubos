import type { MetadataRoute } from 'next';
import { agencyAtThisAddress, origin, read } from '@/lib/site-server';

export const dynamic = 'force-dynamic';

type Address = { slug: string; updatedAt: string; here: boolean; cars: { id: string; updatedAt: string }[] };

/** The list of pages Google reads: the marketplace, the agencies and their cars. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const agencies = (await read<Address[]>('/public/market/addresses').catch(() => null)) ?? [];
  const home = await agencyAtThisAddress();
  if (home) {
    const cars = agencies.find((a) => a.slug === home.slug)?.cars ?? [];
    return [{ url: home.url, changeFrequency: 'daily', priority: 1 }, ...cars.map((c) => ({ url: `${home.url}/${c.id}`, lastModified: c.updatedAt, changeFrequency: 'weekly' as const, priority: 0.7 }))];
  }
  const site = await origin();
  return [
    { url: `${site}/landing`, changeFrequency: 'monthly', priority: 1 },
    { url: `${site}/cars`, changeFrequency: 'daily', priority: 1 },
    ...agencies.filter((a) => a.here).map((a) => ({ url: `${site}/agency/${a.slug}`, lastModified: a.updatedAt, changeFrequency: 'daily' as const, priority: 0.8 })),
    ...agencies.flatMap((a) => a.cars.map((c) => ({ url: `${site}/cars/${c.id}`, lastModified: c.updatedAt, changeFrequency: 'weekly' as const, priority: 0.6 }))),
    ...['privacy', 'terms', 'support'].map((p) => ({ url: `${site}/${p}`, changeFrequency: 'yearly' as const, priority: 0.2 })),
  ];
}
