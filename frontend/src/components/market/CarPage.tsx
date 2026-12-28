"use client";

import { useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { ArrowLeft, CalendarDays, Check, Fuel, IdCard, MapPin, Settings2, Users } from 'lucide-react';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { Score } from '@/components/Stars';
import { useTx } from '@/i18n/tx';
import { FUEL_WORD, GEARBOX_WORD } from '@/lib/car-list';
import { cityName, fill, KIND_WORD, SERVICE_WORD, stayQuery, type CarPageData, type MarketCar } from '@/lib/site';
import { useSiteBase } from '@/lib/site-base';
import { cn } from '@/lib/utils';
import { CarCard } from './CarCard';
import { AgencyFrame, AgencyLogo, MarketFrame, wrap } from './Frames';
import { KindIcon } from './KindIcon';
import { RequestBox } from './RequestBox';
import { ShareButton } from './ShareButton';

function Gallery({ photos, name }: { photos: string[]; name: string }) {
  const tx = useTx();
  const [shown, setShown] = useState(0);
  return (
    <div>
      <AgencyImage src={photos[shown]} alt={name} slot="car" ratio="3 / 2" rounded="rounded-2xl" size="large" sizes="(min-width: 1024px) 55vw, 100vw" eager />
      {photos.length > 1 && (
        <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
          {photos.map((p, i) => (
            <button key={p} type="button" aria-label={fill(tx('Photo {n}'), { n: i + 1 })} aria-pressed={i === shown} onClick={() => setShown(i)} className={cn('w-24 shrink-0 overflow-hidden rounded-xl outline-none ring-2 focus-visible:ring-primary sm:w-28', i === shown ? 'ring-primary' : 'ring-transparent hover:ring-border')}>
              <AgencyImage src={p} alt="" slot="car" ratio="3 / 2" rounded="rounded-none" size="thumb" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** One car: on the marketplace, or on the website of its agency (`own`). */
export function CarPage({ car, more, own }: { car: CarPageData; more: MarketCar[]; own: boolean }) {
  const tx = useTx();
  const locale = useLocale();
  const format = useFormatter();
  const { agency } = car;
  const name = `${car.brand} ${car.model}`;
  const city = cityName(agency.city, locale);
  const base = useSiteBase(agency.slug);
  const home = own ? base || '/' : '/cars';
  const facts = [
    { icon: CalendarDays, text: format.number(car.year, { useGrouping: false }) },
    { icon: Settings2, text: tx(GEARBOX_WORD[car.gearbox] ?? car.gearbox) },
    { icon: Fuel, text: tx(FUEL_WORD[car.fuelType] ?? car.fuelType) },
    ...(car.seats ? [{ icon: Users, text: fill(tx('{n} seats'), { n: car.seats }) }] : []),
  ];
  const needs = [
    tx('Your ID card or passport'),
    agency.licenseYears ? fill(tx(agency.licenseYears === 1 ? 'A driving licence of 1 year or more' : 'A driving licence of {n} years or more'), { n: agency.licenseYears }) : tx('Your driving licence'),
    ...(agency.minAge ? [fill(tx('You are {n} or older'), { n: agency.minAge })] : []),
  ];

  const page = (
    <div className={cn(wrap, 'pt-6 sm:pt-8')}>
      <Link href={`${home}?${stayQuery(car)}`} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />{own ? tx('Our cars') : tx('All cars')}
      </Link>
      <div className="mt-3 grid gap-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12">
        <div>
          <Gallery photos={car.photos} name={name} />
          <div className="mt-7 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{name}</h1>
              <p className="mt-2 flex items-center gap-2 text-text-muted"><MapPin className="h-4 w-4" />{city}</p>
            </div>
            <ShareButton title={`${name}, ${agency.name}`} url={own ? `${agency.url}/${car.id}` : `/cars/${car.id}`} />
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-8 gap-y-4 border-y border-hairline py-5 font-medium">
            <li className="flex items-center gap-2.5"><KindIcon kind={car.category} className="h-5 w-auto text-primary [&_.fill-surface]:fill-background" />{tx(KIND_WORD[car.category])}</li>
            {facts.map((f) => <li key={f.text} className="flex items-center gap-2.5"><f.icon className="h-5 w-5 text-primary" />{f.text}</li>)}
          </ul>
        </div>

        {/* On a phone the question "which days?" comes right after the car, before the details. */}
        <div className="lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start"><RequestBox car={car} own={own} /></div>

        <div>
          <div className="grid gap-8 sm:grid-cols-2">
            {agency.services.length > 0 && (
              <div>
                <h2 className="text-lg font-semibold">{tx('With this agency')}</h2>
                <ul className="mt-3 space-y-2">
                  {agency.services.filter((s) => SERVICE_WORD[s]).map((s) => <li key={s} className="flex items-start gap-2.5"><Check className="mt-0.5 h-5 w-5 shrink-0 text-primary" />{tx(SERVICE_WORD[s])}</li>)}
                </ul>
              </div>
            )}
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold"><IdCard className="h-5 w-5 text-primary" />{tx('What you need')}</h2>
              <ul className="mt-3 list-disc space-y-1.5 ps-5 marker:text-primary">{needs.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          </div>

          {!own && (
            <a href={agency.url} className="mt-9 flex items-center gap-4 rounded-2xl bg-surface p-5 ring-1 ring-hairline hover:ring-2 hover:ring-primary">
              <AgencyLogo site={agency} size={56} />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-x-3"><span dir="auto" className="truncate text-lg font-semibold">{agency.name}</span>{agency.stars && <Score {...agency.stars} />}</span>
                <span className="block text-sm font-semibold text-primary">{tx('See the website of this agency')}</span>
              </span>
              {agency.isDemo && <span className="ms-auto rounded-md bg-[#fff3cf] px-2 py-1 text-xs font-semibold text-[#5c4300]">{tx('Example')}</span>}
            </a>
          )}
        </div>
      </div>

      {more.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-6 text-2xl font-semibold tracking-tight">{own ? tx('Our other cars') : fill(tx('More cars from {agency}'), { agency: agency.name })}</h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">{more.map((c) => <li key={c.id}><CarCard car={c} stay={car} own={own} /></li>)}</ul>
        </section>
      )}
    </div>
  );
  return own ? <AgencyFrame site={agency} bar={false}>{page}</AgencyFrame> : <MarketFrame>{page}</MarketFrame>;
}
