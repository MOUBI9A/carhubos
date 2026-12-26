"use client";

import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Car, Check, ChevronRight, Globe, ImagePlus, Plus, UserPlus, Users, X, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { fill } from '@/lib/site';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { cn } from '@/lib/utils';

type StepKey = 'car' | 'photo' | 'client' | 'booking' | 'site' | 'team';
interface FirstSteps {
  since: string;
  closed: boolean;
  done: Record<StepKey, boolean>;
}

/** In the order a new agency does them. `book` opens the booking window of the home page. */
const STEPS: { key: StepKey; icon: LucideIcon; title: string; why: string; href?: string }[] = [
  { key: 'car', icon: Car, title: 'Add your cars', why: 'With the plate and the price for one day.', href: '/dashboard/fleet?add=1' },
  { key: 'photo', icon: ImagePlus, title: 'Put a photo on a car', why: 'Your website and the marketplace show it to clients.', href: '/dashboard/fleet' },
  { key: 'client', icon: UserPlus, title: 'Add your clients', why: 'One by one, or all of them from an Excel file.', href: '/dashboard/customers' },
  { key: 'booking', icon: Plus, title: 'Make your first booking', why: 'Client, car and days: the contract makes itself.' },
  { key: 'site', icon: Globe, title: 'Put your logo on your website', why: 'Then share its link on WhatsApp and Instagram.', href: '/dashboard/website' },
  { key: 'team', icon: Users, title: 'Invite your team', why: 'Each person gets their own access. Alone? Skip this one.', href: '/dashboard/staff' },
];

export const firstStepsKey = ['first-steps'] as const;

/**
 * The first week of a new agency: six things to do, ticked by the server from what exists.
 * It goes away when all are done, or when the owner says they do not need it.
 */
export function FirstWeek({ owner, onBook }: { owner: boolean; onBook: () => void }) {
  const tx = useTx();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: firstStepsKey, queryFn: () => api.get<FirstSteps>('/agencies/first-steps').then((r) => r.data), staleTime: 30_000 });
  if (!data || data.closed) return null;
  const steps = STEPS.filter((s) => owner || (s.key !== 'site' && s.key !== 'team'));
  const done = steps.filter((s) => data.done[s.key]).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !data.done[s.key]);

  const close = async () => {
    queryClient.setQueryData<FirstSteps>(firstStepsKey, { ...data, closed: true });
    await api.post('/agencies/first-steps/close').catch(() => queryClient.invalidateQueries({ queryKey: firstStepsKey }));
  };

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-start justify-between gap-4 p-5 pb-4 sm:p-6 sm:pb-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">{tx('Your first week')}</h2>
          <p className="mt-1 text-sm text-text-muted">{fill(tx('{done} of {all} done. Do them in the order you like.'), { done, all: steps.length })}</p>
        </div>
        {owner && (
          <button type="button" onClick={close} aria-label={tx('I do not need this guide')} title={tx('I do not need this guide')} className="-me-2 -mt-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-text-faint hover:bg-surface-raised hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        )}
      </div>
      <div className="mx-5 h-2 overflow-hidden rounded-full bg-surface-raised sm:mx-6" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label={tx('Your first week')}>
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-4 divide-y divide-hairline border-t border-hairline">
        {steps.map((s) => {
          const ok = data.done[s.key];
          const row = (
            <>
              <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2', ok ? 'border-success bg-success text-white' : s === next ? 'border-primary text-primary' : 'border-border text-text-faint')}>
                {ok ? <Check className="h-4 w-4" strokeWidth={3} aria-label={tx('Done')} /> : <s.icon className="h-4 w-4" aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block font-medium', ok ? 'text-text-muted line-through decoration-text-faint' : 'text-foreground')}>{tx(s.title)}</span>
                {!ok && <span className="block text-sm text-text-muted">{tx(s.why)}</span>}
              </span>
              {!ok && <ChevronRight className="h-5 w-5 shrink-0 text-text-faint rtl:rotate-180" aria-hidden />}
            </>
          );
          const look = cn('flex min-h-14 w-full items-center gap-4 px-5 py-3 text-start sm:px-6', !ok && 'transition-colors hover:bg-surface-raised');
          return (
            <li key={s.key}>
              {ok ? <div className={look}>{row}</div> : s.href ? <Link href={s.href} className={look}>{row}</Link> : <button type="button" onClick={onBook} className={look}>{row}</button>}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
