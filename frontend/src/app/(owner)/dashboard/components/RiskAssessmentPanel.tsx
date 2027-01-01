"use client";

import { ShieldAlert, ShieldCheck, ShieldQuestion, ShieldX, type LucideIcon } from 'lucide-react';
import { Stars } from '@/components/Stars';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { fill } from '@/lib/site';
import { cn } from '@/lib/utils';
import { BLOCK_REASON, NOTICED, word } from '@/lib/words';
import type { RiskAssessment, RiskStatus } from '../useCustomerRisk';

/** The answer in one short line, and what to do about it. */
const ANSWER: Record<RiskStatus, { icon: LucideIcon; tone: string; title: string; advice: string }> = {
  TRUSTED: { icon: ShieldCheck, tone: 'bg-success/10 text-success', title: 'Good client', advice: 'Other agencies were happy. The normal deposit is enough.' },
  CAUTION: { icon: ShieldAlert, tone: 'bg-warning/10 text-warning', title: 'Be careful', advice: 'Ask for a bigger deposit, and film the car before it leaves.' },
  BLACKLISTED: { icon: ShieldX, tone: 'bg-danger/10 text-danger', title: 'Blocked client', advice: 'An agency blocked this client. Read why before you decide.' },
  NEW: { icon: ShieldQuestion, tone: 'bg-surface-raised text-text-muted', title: 'New client', advice: 'No agency knows this client yet. Check the ID card, take the full deposit, and film the car.' },
};

const KNOWN = { icon: ShieldCheck, tone: 'bg-primary/10 text-primary', title: 'You know this client', advice: 'Other agencies have not written anything.' };

/** What other agencies say about a client, shown while a booking is made. */
export function RiskAssessmentPanel({
  assessment,
  isLoading,
  isError,
  mayDecide,
  overrideReason,
  onOverrideChange,
}: {
  assessment?: RiskAssessment;
  isLoading: boolean;
  isError?: boolean;
  /** The owner or a manager: an agent cannot open a blocked client. */
  mayDecide: boolean;
  overrideReason: string;
  onOverrideChange: (v: string) => void;
}) {
  const tx = useTx();
  const dates = useDates();
  if (isLoading) return <p className="rounded-2xl border border-hairline p-4 text-sm text-text-muted" aria-live="polite">{tx('Checking this client…')}</p>;
  if (isError || !assessment) return <p className="rounded-2xl border border-hairline p-4 text-sm text-text-muted">{tx('The check is not available now')}</p>;

  const own = assessment.own ?? { rentals: 0, last: null };
  // A client of the last years is not a stranger, even when no other agency wrote about them.
  const known = assessment.status === 'NEW' && own.rentals > 0;
  const { icon: Icon, tone, title, advice } = known ? KNOWN : ANSWER[assessment.status];
  const rentals = own.rentals > 0 && own.last && fill(tx(own.rentals === 1 ? '1 rental with you, in {month}.' : '{n} rentals with you, the last one in {month}.'), { n: own.rentals, month: dates.month(own.last) });
  const flag = assessment.flags[0];
  const review = assessment.latestReview;
  const from = (name: string, city: string) => [name, city].filter(Boolean).join(', ');

  return (
    <section aria-label={tx('What other agencies say')} className={cn('rounded-2xl border p-4 sm:p-5', assessment.status === 'BLACKLISTED' ? 'border-danger/40' : 'border-hairline')}>
      <div className="flex items-start gap-3">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', tone)}><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-text-muted">{tx('What other agencies say')}</p>
          <h4 className="font-semibold text-foreground">{tx(title)}</h4>
          {rentals && <p className="mt-0.5 text-sm font-medium text-foreground">{rentals}</p>}
          <p className="mt-0.5 text-sm text-text-muted">{tx(assessment.ownBlock ? 'Your agency blocked this client.' : advice)}</p>
        </div>
        {assessment.reviewCount > 0 && (
          <div className="shrink-0 text-end">
            <Stars value={assessment.globalScore} />
            <p className="mt-1 text-xs text-text-muted">
              {assessment.reviewCount === 1 ? tx('1 rental') : fill(tx('{n} rentals'), { n: assessment.reviewCount })}
              {assessment.agencyCount > 1 && <>, {fill(tx('{n} agencies'), { n: assessment.agencyCount })}</>}
            </p>
          </div>
        )}
      </div>

      {assessment.status === 'BLACKLISTED' && flag && (
        <div role="alert" className="mt-4 rounded-xl bg-danger/10 p-4">
          <p className="text-sm font-semibold text-danger">{tx(word(BLOCK_REASON, flag.reason))}</p>
          {flag.details && <p dir="auto" className="mt-1 text-sm text-foreground">{flag.details}</p>}
          <p className="mt-1 text-xs text-text-muted">{from(flag.agencyName, flag.agencyCity)}, {dates.short(flag.createdAt)}</p>
        </div>
      )}

      {assessment.tags.length > 0 && (
        <ul aria-label={tx('What they noticed')} className="mt-4 flex flex-wrap gap-2">
          {assessment.tags.map((t) => (
            <li key={t.tag} className={cn('rounded-full px-3 py-1 text-xs font-medium', t.sentiment === 'pos' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger')}>
              {tx(word(NOTICED, t.tag))}{t.count > 1 && ` × ${t.count}`}
            </li>
          ))}
        </ul>
      )}

      {review?.comment && (
        <figure className="mt-4 border-t border-hairline pt-4">
          <blockquote dir="auto" className="text-sm text-foreground">“{review.comment}”</blockquote>
          <figcaption className="mt-1 text-xs text-text-muted">{from(review.agencyName, review.agencyCity)}, {dates.short(review.createdAt)}</figcaption>
        </figure>
      )}

      {assessment.blocked && !mayDecide && (
        <p className="mt-4 border-t border-hairline pt-4 text-sm font-medium text-foreground">{tx('Only the owner or a manager can book this client. Ask them.')}</p>
      )}

      {assessment.blocked && mayDecide && (
        <label className="mt-4 block border-t border-hairline pt-4 text-sm font-medium text-foreground">
          {tx('A manager must decide')}
          <input
            type="text"
            value={overrideReason}
            onChange={(e) => onOverrideChange(e.target.value)}
            placeholder={tx('Write the reason…')}
            className="mt-1.5 h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm font-normal text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-danger"
          />
          <span className="mt-1.5 block text-xs font-normal text-text-muted">
            {tx('This booking is blocked. With a reason it can go on, and the name of the manager is saved.')}
          </span>
        </label>
      )}
    </section>
  );
}
