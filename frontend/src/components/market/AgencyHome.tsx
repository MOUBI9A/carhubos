"use client";

import { useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { Check, Clock, IdCard, MapPin, MessageCircle, Phone, Share2, Star } from 'lucide-react';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { useTx } from '@/i18n/tx';
import { addDays, autoAbout, autoTagline, cityName, fill, SERVICE_WORD, showPhone, telLink, whatsappLink, type AgencySite, type MarketResult } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';
import { AgencyFrame, wrap } from './Frames';
import { PricePlate } from './PricePlate';
import { CarGrid, KindChoice, useSearchAddress } from './Results';
import { ShareButton } from './ShareButton';
import { SiteReviews } from './SiteReviews';
import { SocialLinks } from './SocialLinks';
import { StaySearch } from './StaySearch';
import { WaitBox } from './WaitBox';

const apiBase = process.env.NEXT_PUBLIC_API_URL || '/api';

/** One visit per browser session. Nothing about the person is sent. */
function useVisit(slug: string) {
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).has('preview')) return;
      const key = `visit:${slug}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
      navigator.sendBeacon(`${apiBase}/public/sites/${encodeURIComponent(slug)}/visit`);
    } catch {
      // Counting visits never matters more than the page.
    }
  }, [slug]);
}

function OpeningHours({ site }: { site: AgencySite }) {
  const tx = useTx();
  const dates = useDates();
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Casablanca', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1;
    const time = `${get('hour')}:${get('minute')}`;
    setOpen(site.services.includes('OPEN_24H') || (site.openDays.includes(day) && time >= site.openFrom && time < site.openTo));
  }, [site]);
  return (
    <div>
      <p className="flex items-center gap-2 font-semibold"><Clock className="h-5 w-5 text-primary" />{tx('Opening hours')}</p>
      {site.services.includes('OPEN_24H') ? (
        <p className="mt-2">{tx('Open day and night')}</p>
      ) : (
        <>
          <p className="mt-2 text-lg font-semibold tabular" dir="ltr">{site.openFrom} – {site.openTo}</p>
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={tx('Open days')}>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => {
              const yes = site.openDays.includes(d);
              return (
                <li key={d} className={cn('rounded-md px-2 py-1 text-sm font-medium', yes ? 'bg-primary/10 text-primary' : 'text-text-muted line-through')}>
                  {dates.weekday(addDays('2024-01-01', d - 1))}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {open !== null && <p className={cn('mt-3 text-sm font-semibold', open ? 'text-success' : 'text-text-muted')}>{open ? tx('Open now') : tx('Closed now. You can still ask for a car.')}</p>}
    </div>
  );
}

/** /agency/<name> : the website an agency gets by itself. */
export function AgencyHome({ site, result }: { site: AgencySite; result: MarketResult }) {
  const tx = useTx();
  const locale = useLocale();
  const format = useFormatter();
  const dates = useDates();
  const { go, busy, value } = useSearchAddress();
  const list = useRef<HTMLElement>(null);
  const pressed = useRef(false);
  useVisit(site.slug);
  useEffect(() => {
    if (!busy && pressed.current) {
      pressed.current = false;
      list.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [busy, result]);

  const city = cityName(site.city, locale);
  const words = { name: site.name, city };
  const chat = whatsappLink(site.businessPhone, tx('Hello, I would like to rent a car.'));
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([site.name, site.address, site.city].filter(Boolean).join(', '))}`;
  const needs = [
    tx('Your ID card or passport'),
    site.licenseYears ? fill(tx(site.licenseYears === 1 ? 'A driving licence of 1 year or more' : 'A driving licence of {n} years or more'), { n: site.licenseYears }) : tx('Your driving licence'),
    ...(site.minAge ? [fill(tx('You are {n} or older'), { n: site.minAge })] : []),
  ];

  return (
    <AgencyFrame site={site}>
      {/* The agency's colour on one side, its best picture on the other. */}
      <section className="bg-primary text-primary-foreground">
        <div className="grid lg:min-h-[31rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="order-2 flex flex-col justify-center px-4 pb-24 pt-9 sm:px-6 lg:order-1 lg:py-16 lg:pe-14 lg:ps-[max(1.5rem,calc((100vw-72rem)/2+1.5rem))]">
            <h1 className="text-4xl font-bold leading-[1.08] tracking-tight [overflow-wrap:anywhere] sm:text-5xl">{site.name}</h1>
            <p className="mt-4 max-w-md text-xl leading-snug opacity-95">{site.tagline || fill(tx(autoTagline), words)}</p>
            <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 font-medium">
              <span className="flex items-center gap-2"><MapPin className="h-5 w-5" />{city}</span>
              {!!site.reviews?.count && <a href="#reviews" className="flex items-center gap-1.5 underline-offset-4 hover:underline"><Star className="h-5 w-5 fill-current" />{format.number(site.reviews.average, { minimumFractionDigits: 1 })} <span className="opacity-90">({fill(tx(site.reviews.count === 1 ? '1 opinion' : '{n} opinions'), { n: site.reviews.count })})</span></a>}
            </p>
            {!!site.fromPrice && (
              <p className="mt-7 flex flex-wrap items-center gap-3 font-medium">{tx('Cars from')} <PricePlate size="lg" price={format.number(site.fromPrice)} unit={tx('day')} /></p>
            )}
          </div>
          <AgencyImage src={site.coverUrl} alt="" slot="agency" rounded="rounded-none" fill eager sizes="(min-width: 1024px) 50vw, 100vw" className="order-1 min-h-56 sm:min-h-80 lg:order-2" />
        </div>
      </section>

      <div className={cn(wrap, 'relative -mt-14')}>
        <StaySearch
          key={`${result.from}${result.to}`}
          from={result.from}
          to={result.to}
          busy={busy}
          onSearch={(s) => {
            pressed.current = true;
            go(s);
          }}
        />
      </div>

      <section id="cars" ref={list} className={cn(wrap, 'scroll-mt-24 pt-14')}>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div aria-live="polite">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{tx('Our cars')}</h2>
            <p className="mt-1 text-text-muted">
              {fill(tx(result.total === 1 ? '1 car free, {from} – {to}' : '{n} cars free, {from} – {to}'), { n: result.total, from: dates.medium(result.from), to: dates.medium(result.to) })}
            </p>
          </div>
          {result.total + (value('type') ? 9 : 0) > 5 && <KindChoice types={result.types} value={value('type')} onChange={(type) => go({ type })} />}
        </div>
        <CarGrid
          result={result}
          own
          busy={busy}
          onPage={(p) => {
            pressed.current = true;
            go({ page: String(p) });
          }}
          empty={
            <div className="rounded-2xl border border-dashed border-border bg-surface px-6 py-14 text-center">
              <p className="text-lg font-semibold">{tx('No car is free on these days.')}</p>
              <div className="mt-2"><WaitBox site={site} from={result.from} to={result.to} type={value('type')} /></div>
              {chat && <a href={chat} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"><MessageCircle className="h-4 w-4" />{tx('Or write on WhatsApp')}</a>}
            </div>
          }
        />
      </section>

      <SiteReviews site={site} />

      <section id="about" className="mt-20 scroll-mt-24 border-t border-hairline bg-surface">
        <div className={cn(wrap, 'grid gap-12 py-16 lg:grid-cols-[1.25fr_1fr] lg:gap-20')}>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{tx('The agency')}</h2>
            <p className="mt-4 max-w-prose whitespace-pre-line text-lg leading-relaxed text-foreground">{site.about || fill(tx(autoAbout), words)}</p>
            {site.services.length > 0 && (
              <ul className="mt-8 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                {site.services.filter((s) => SERVICE_WORD[s]).map((s) => (
                  <li key={s} className="flex items-start gap-2.5 font-medium"><Check className="mt-0.5 h-5 w-5 shrink-0 text-primary" />{tx(SERVICE_WORD[s])}</li>
                ))}
              </ul>
            )}
            <div className="mt-10 border-t border-hairline pt-8">
              <p className="flex items-center gap-2 font-semibold"><IdCard className="h-5 w-5 text-primary" />{tx('What you need')}</p>
              <ul className="mt-3 list-disc space-y-1.5 ps-5 marker:text-primary">{needs.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          </div>
          <div className="space-y-8 lg:border-s lg:border-hairline lg:ps-12">
            <OpeningHours site={site} />
            <div>
              <p className="flex items-center gap-2 font-semibold"><MapPin className="h-5 w-5 text-primary" />{tx('Address')}</p>
              <p className="mt-2">{site.address || city}</p>
              <a href={map} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center font-semibold text-primary hover:underline">{tx('Open the map')}</a>
            </div>
            {site.businessPhone && (
              <div>
                <p className="flex items-center gap-2 font-semibold"><Phone className="h-5 w-5 text-primary" />{tx('Phone')}</p>
                <a href={telLink(site.businessPhone)} className="inline-flex min-h-11 items-center text-lg font-semibold hover:underline" dir="ltr">{showPhone(site.businessPhone)}</a>
              </div>
            )}
            <div>
              <p className="flex items-center gap-2 font-semibold"><Share2 className="h-5 w-5 text-primary" />{tx('Follow and share')}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <SocialLinks site={site} />
                <ShareButton title={site.name} url={site.url} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </AgencyFrame>
  );
}
