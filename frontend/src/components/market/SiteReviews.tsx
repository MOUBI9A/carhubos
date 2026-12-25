"use client";

import { useState } from 'react';
import { useFormatter } from '@/i18n/format';
import { Star } from 'lucide-react';
import { Stars } from '@/components/Stars';
import { useTx } from '@/i18n/tx';
import { fill, type AgencySite } from '@/lib/site';
import { cn } from '@/lib/utils';
import { wrap } from './Frames';

const FIRST = 3;

/** What real clients said. The section does not exist until somebody has answered. */
export function SiteReviews({ site }: { site: AgencySite }) {
  const tx = useTx();
  const format = useFormatter();
  const [all, setAll] = useState(false);
  const { reviews } = site;
  if (!reviews?.count) return null;
  const items = all ? reviews.items : reviews.items.slice(0, FIRST);
  return (
    <section id="reviews" className={cn(wrap, 'scroll-mt-24 pt-20')}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{tx('What clients say')}</h2>
          <p className="mt-1 text-text-muted">{tx('Only people who rented a car here can write.')}</p>
        </div>
        <p className="flex items-center gap-2.5">
          <Star aria-hidden className="h-8 w-8 fill-[#f5a300] text-[#f5a300]" />
          <span className="text-4xl font-bold tabular tracking-tight">{format.number(reviews.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
          <span className="text-text-muted">{fill(tx(reviews.count === 1 ? '1 opinion' : '{n} opinions'), { n: reviews.count })}</span>
        </p>
      </div>
      <ul className="mt-8 divide-y divide-hairline border-y border-hairline">
        {items.map((r) => (
          <li key={r.id} className="grid gap-x-10 gap-y-3 py-7 md:grid-cols-[14rem_1fr]">
            <div>
              <Stars value={r.rating} size="h-5 w-5" />
              <p className="mt-2 font-semibold"><bdi>{r.name}</bdi></p>
              <p className="text-sm text-text-muted"><bdi>{r.car}</bdi>, {format.dateTime(new Date(r.answeredAt), { month: 'long', year: 'numeric', timeZone: 'Africa/Casablanca' })}</p>
            </div>
            <div className="max-w-prose">
              {r.comment && <p dir="auto" className="w-fit whitespace-pre-line text-lg leading-relaxed [overflow-wrap:anywhere]">{r.comment}</p>}
              {r.reply && (
                <div className="mt-4 rounded-xl bg-surface px-4 py-3 ring-1 ring-hairline">
                  <p className="text-sm font-semibold">{fill(tx('Answer from {name}'), { name: site.name })}</p>
                  <p dir="auto" className="mt-1 w-fit whitespace-pre-line text-text-muted [overflow-wrap:anywhere]">{r.reply}</p>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {reviews.items.length > FIRST && !all && (
        <button type="button" onClick={() => setAll(true)} className="mt-5 min-h-11 font-semibold text-primary hover:underline">{tx('Read more opinions')}</button>
      )}
    </section>
  );
}
