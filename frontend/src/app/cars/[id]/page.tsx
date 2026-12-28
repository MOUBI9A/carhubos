import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Fresh } from '@/components/Fresh';
import { CarPage } from '@/components/market/CarPage';
import { madeNow } from '@/lib/site-server';
import { carMetadata, loadCar, type Search } from '@/components/market/load-car';

type Props = { params: Promise<{ id: string }>; searchParams: Search };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return carMetadata((await params).id);
}

export default async function Page({ params, searchParams }: Props) {
  const found = await loadCar((await params).id, await searchParams);
  if (!found) notFound();
  return (
    <>
      <Fresh madeAt={madeNow()} />
      <CarPage {...found} own={false} />
    </>
  );
}
