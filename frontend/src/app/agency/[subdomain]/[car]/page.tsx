import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Fresh } from '@/components/Fresh';
import { CarPage } from '@/components/market/CarPage';
import { SiteBase } from '@/lib/site-base';
import { madeNow, siteBase } from '@/lib/site-server';
import { carMetadata, loadCar, type Search } from '@/components/market/load-car';

type Props = { params: Promise<{ subdomain: string; car: string }>; searchParams: Search };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { car, subdomain } = await params;
  return carMetadata(car, subdomain);
}

export default async function Page({ params, searchParams }: Props) {
  const { car, subdomain } = await params;
  const found = await loadCar(car, await searchParams, subdomain);
  if (!found) notFound();
  return (
    <SiteBase base={await siteBase(subdomain)}>
      <Fresh madeAt={madeNow()} />
      <CarPage {...found} own />
    </SiteBase>
  );
}
