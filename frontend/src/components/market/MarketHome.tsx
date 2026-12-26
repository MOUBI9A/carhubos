"use client";

import { useEffect, useRef } from 'react';
import { useLocale } from 'next-intl';
import { MapPin } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { cityName, fill, type MarketResult } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';
import { MarketFrame, wrap } from './Frames';
import { CarGrid, KindChoice, SmallChoices, useSearchAddress } from './Results';
import { StaySearch } from './StaySearch';

/** /cars : the free cars of all agencies. */
export function MarketHome({ result }: { result: MarketResult }) {
  const tx = useTx();
  const locale = useLocale();
  const dates = useDates();
  const { go, busy, value } = useSearchAddress();
  const list = useRef<HTMLElement>(null);
  const pressed = useRef(false);
  const city = value('city');

  // After a search the cars come into view; a small filter leaves the page where it is.
  useEffect(() => {
    if (!busy && pressed.current) {
      pressed.current = false;
      list.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [busy, result]);

  const title = city
    ? fill(tx(result.total === 1 ? '1 car free in {city}' : '{n} cars free in {city}'), { n: result.total, city: cityName(city, locale) })
    : fill(tx(result.total === 1 ? '1 car free in Morocco' : '{n} cars free in Morocco'), { n: result.total });

  return (
    <MarketFrame>
      <section className="relative isolate bg-[#1b1420]">
        <img src="/img/car-street.webp" alt="" fetchPriority="high" decoding="async" className="absolute inset-0 -z-10 h-full w-full object-cover object-[50%_62%] rtl:-scale-x-100" />
        <div className="absolute inset-0 -z-10 bg-linear-to-r from-[#1b1420]/90 via-[#1b1420]/60 to-[#1b1420]/20 rtl:bg-linear-to-l" />
        <div className={cn(wrap, 'pb-10 pt-16 sm:pb-14 sm:pt-28')}>
          <h1 className="max-w-3xl font-display text-[2.6rem] font-medium leading-[1.05] tracking-tight text-white sm:text-6xl">{tx('Rent a car anywhere in Morocco')}</h1>
          <p className="mt-4 max-w-xl text-lg text-white/90">{tx('See the free cars of all agencies. Ask for one in a minute, without an account.')}</p>
          <StaySearch
            key={`${result.from}${result.to}${city}`}
            from={result.from}
            to={result.to}
            city={city}
            cities={result.cities.some((c) => c.name === city) || !city ? result.cities : [{ name: city }, ...result.cities]}
            busy={busy}
            onSearch={(s) => {
              pressed.current = true;
              go(s);
            }}
            className="mt-9"
          />
        </div>
      </section>

      <section ref={list} className={cn(wrap, 'scroll-mt-6 pt-10')}>
        {result.cities.length > 1 && (
          <div role="group" aria-label={tx('City')} className="-mx-4 mb-8 flex gap-x-6 gap-y-3 overflow-x-auto border-b border-hairline px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
            {[{ name: '', count: 0 }, ...result.cities].map((c) => (
              <button
                key={c.name}
                type="button"
                aria-pressed={city === c.name}
                onClick={() => go({ city: c.name })}
                className={cn(
                  '-mb-px flex min-h-12 items-center gap-1.5 whitespace-nowrap border-b-2 text-base font-medium',
                  city === c.name ? 'border-primary text-primary' : 'border-transparent text-text-muted hover:text-foreground',
                )}
              >
                {c.name ? <><MapPin className="h-4 w-4" />{cityName(c.name, locale)} <span className="text-sm font-normal">{c.count}</span></> : tx('All cities')}
              </button>
            ))}
          </div>
        )}
        <KindChoice types={result.types} value={value('type')} onChange={(type) => go({ type })} />
        <div className="mb-6 mt-8 flex flex-wrap items-end justify-between gap-4">
          <div aria-live="polite">
            <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
            <p className="mt-1 text-text-muted">{dates.medium(result.from)} – {dates.medium(result.to)}</p>
          </div>
          <SmallChoices value={value} go={go} />
        </div>
        <CarGrid
          result={result}
          busy={busy}
          onPage={(p) => {
            pressed.current = true;
            go({ page: String(p) });
          }}
          empty={
            <div className="rounded-2xl border border-dashed border-border bg-surface px-6 py-16 text-center">
              <p className="text-lg font-semibold">{tx('No car is free with these choices.')}</p>
              <p className="mt-1 text-text-muted">{tx('Try other days, another city or another kind of car.')}</p>
              <button type="button" onClick={() => go({ city: undefined, type: undefined, gearbox: undefined, maxPrice: undefined })} className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground">
                {tx('Show all cars')}
              </button>
            </div>
          }
        />
      </section>
    </MarketFrame>
  );
}
