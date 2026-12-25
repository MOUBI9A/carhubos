import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CarPage } from '@/components/market/CarPage';
import { carMetadata, loadCar, type Search } from '@/components/market/load-car';

type Props = { params: Promise<{ id: string }>; searchParams: Search };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return carMetadata((await params).id);
}

export default async function Page({ params, searchParams }: Props) {
  const found = await loadCar((await params).id, await searchParams);
  if (!found) notFound();
  return <CarPage {...found} own={false} />;
}
