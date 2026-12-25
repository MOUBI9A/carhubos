import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { Fresh } from '@/components/Fresh';
import { AgencyHome } from '@/components/market/AgencyHome';
import { translate } from '@/i18n/dictionary';
import { autoAbout, autoTagline, cityName, fill, type AgencySite, type MarketResult } from '@/lib/site';
import { SiteBase } from '@/lib/site-base';
import { madeNow, one, read, siteBase } from '@/lib/site-server';

type Props = { params: Promise<{ subdomain: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const getSite = cache((slug: string) => read<AgencySite>(`/public/sites/${encodeURIComponent(slug)}`));

/** What people see when the agency shares its link on WhatsApp, Facebook or Instagram. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite(decodeURIComponent((await params).subdomain)).catch(() => null);
  if (!site) return {};
  const locale = await getLocale();
  const words = { name: site.name, city: cityName(site.city, locale) };
  const title = `${site.name}: ${site.tagline || fill(translate(autoTagline, locale), words)}`;
  const description = (site.about || fill(translate(autoAbout, locale), words)).replace(/\s+/g, ' ').slice(0, 200);
  const url = site.url;
  return {
    title,
    description,
    alternates: { canonical: url },
    ...(site.logoUrl ? { icons: { icon: site.logoUrl, apple: site.logoUrl } } : {}),
    ...(site.isDemo ? { robots: { index: false } } : {}),
    openGraph: { title, description, url, siteName: site.name, type: 'website', images: site.coverUrl ? [site.coverUrl] : undefined },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function Page({ params, searchParams }: Props) {
  const slug = decodeURIComponent((await params).subdomain);
  const search = await searchParams;
  const site = await getSite(slug);
  if (!site) notFound();
  // Old links with the id of the agency go to its name.
  if (site.slug !== slug) redirect(`/agency/${site.slug}`);
  const query = { from: one(search.from), to: one(search.to), type: one(search.type), page: one(search.page) };
  const cars = `/public/sites/${site.slug}/cars`;
  const result = (await read<MarketResult>(cars, query)) ?? (await read<MarketResult>(cars));
  if (!result) throw new Error('The cars did not load');
  return (
    <SiteBase base={await siteBase(site.slug)}>
      <Fresh madeAt={madeNow()} />
      <AgencyHome site={site} result={result} />
    </SiteBase>
  );
}
