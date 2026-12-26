"use client";

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { Fuel, MapPin, Settings2, Users } from 'lucide-react';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { Score } from '@/components/Stars';
import { useTx } from '@/i18n/tx';
import { FUEL_WORD, GEARBOX_WORD } from '@/lib/car-list';
import { cityName, fill, stayQuery, type MarketCar } from '@/lib/site';
import { useSiteBase } from '@/lib/site-base';
import { PricePlate } from './PricePlate';

export function CarFacts({ car, className = '' }: { car: Pick<MarketCar, 'fuelType' | 'gearbox' | 'seats'>; className?: string }) {
  const tx = useTx();
  return (
    <p className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted ${className}`}>
      <span className="flex items-center gap-1.5"><Settings2 className="h-4 w-4" />{tx(GEARBOX_WORD[car.gearbox] ?? car.gearbox)}</span>
      <span className="flex items-center gap-1.5"><Fuel className="h-4 w-4" />{tx(FUEL_WORD[car.fuelType] ?? car.fuelType)}</span>
      {car.seats && <span className="flex items-center gap-1.5"><Users className="h-4 w-4" />{fill(tx('{n} seats'), { n: car.seats })}</span>}
    </p>
  );
}

/**
 * One car in a list. `own` = on the website of its agency, where no other agency is named.
 * `onChoose` = the car opens on the same page (client account) and not on a page of its own.
 */
export function CarCard({ car, stay, own = false, onChoose }: { car: MarketCar; stay: { from: string; to: string; days: number }; own?: boolean; onChoose?: () => void }) {
  const tx = useTx();
  const locale = useLocale();
  const format = useFormatter();
  const base = useSiteBase(car.agency.slug);
  const name = `${car.brand} ${car.model}`;
  const look = 'group relative flex h-full overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(26,25,35,.06),0_10px_28px_-18px_rgba(26,25,35,.35)] outline-none ring-1 ring-hairline transition-shadow hover:ring-2 hover:ring-primary focus-visible:ring-2 focus-visible:ring-primary sm:flex-col';
  const example = car.agency.isDemo && !own && (
    <span className="absolute start-2 top-2 rounded-[6px] bg-white/95 px-2 py-1 text-xs font-semibold text-[#16151d] sm:start-auto sm:end-3 sm:top-3">{tx('Example')}</span>
  );
  const inside = (
    <>
      {/* Phone: a small picture beside the words, so more cars fit on one screen. */}
      <div className="relative w-[7.5rem] shrink-0 sm:hidden">
        <AgencyImage src={car.photos[0]} alt={name} slot="car" fill rounded="rounded-none" size="thumb" className="absolute inset-0" />
        {example}
      </div>
      <div className="relative hidden sm:block">
        <AgencyImage src={car.photos[0]} alt={name} slot="car" ratio="3 / 2" rounded="rounded-none" />
        <PricePlate price={format.number(car.pricePerDay)} unit={tx('day')} className="absolute bottom-3 start-3" />
        {example}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3.5 sm:gap-2 sm:p-5">
        <h3 className="text-base font-semibold leading-snug tracking-tight text-foreground sm:text-lg">
          {name} <span className="font-normal text-text-muted">{car.year}</span>
        </h3>
        <CarFacts car={car} className="max-sm:gap-x-3" />
        {!own && (
          <p className="flex min-w-0 items-center gap-1.5 text-sm text-text-muted sm:hidden">
            <span dir="auto" className="truncate font-medium text-foreground">{car.agency.name}</span>
            <span className="shrink-0">{cityName(car.agency.city, locale)}</span>
          </p>
        )}
        {/* Phone: the price in words, on two short lines. */}
        <p className="mt-auto pt-1 text-sm text-text-muted sm:hidden">
          <span className="text-base font-semibold text-foreground">{format.number(car.pricePerDay)} {tx('MAD')}</span> / {tx('day')}
          <span className="block">
            {!!car.off && <span className="me-1.5 rounded-[6px] bg-success/10 px-1.5 py-0.5 text-xs font-semibold text-success" dir="ltr">−{car.off}%</span>}
            {format.number(car.total)} {tx('MAD')} {fill(tx(stay.days === 1 ? 'for 1 day' : 'for {n} days'), { n: stay.days })}
          </span>
        </p>
        <div className="mt-auto flex items-end justify-between gap-3 pt-3 max-sm:hidden">
          {own ? (
            <span className="text-sm font-semibold text-primary group-hover:underline">{tx('See this car')}</span>
          ) : (
            <span className="min-w-0 text-sm text-text-muted">
              <span className="flex items-center gap-2"><span dir="auto" className="truncate font-medium text-foreground">{car.agency.name}</span>{car.agency.stars && <Score {...car.agency.stars} />}</span>
              <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5 shrink-0" />{cityName(car.agency.city, locale)}</span>
            </span>
          )}
          <span className="shrink-0 text-end text-sm text-text-muted">
            {!!car.off && <span className="me-1.5 rounded-[6px] bg-success/10 px-1.5 py-0.5 text-xs font-semibold text-success" dir="ltr">−{car.off}%</span>}
            <span className="font-semibold text-foreground">{format.number(car.total)} {tx('MAD')}</span>
            <br />
            {fill(tx(stay.days === 1 ? 'for 1 day' : 'for {n} days'), { n: stay.days })}
          </span>
        </div>
      </div>
    </>
  );
  if (onChoose)
    return (
      <div className={look}>
        {inside}
        <button type="button" onClick={onChoose} aria-label={`${tx('Book now')}: ${name}`} className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-primary" />
      </div>
    );
  return <Link href={`${own ? base : '/cars'}/${car.id}?${stayQuery(stay)}`} className={look}>{inside}</Link>;
}
