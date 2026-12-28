"use client";

import Link from 'next/link';
import { useFormatter, useLocale } from 'next-intl';
import { Check, Phone, Wrench } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Avatar } from '@/components/ui/Avatar';
import { useAuth } from '@/lib/contexts/AuthContext';
import { formatDate } from '@/lib/format';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';
import { useTx } from '@/i18n/tx';
import type { Accident, AccidentStatus } from './useAccidents';

export const STAGES: { key: AccidentStatus; label: string }[] = [
  { key: 'REPORTED', label: 'Reported' },
  { key: 'INVESTIGATING', label: 'Being checked' },
  { key: 'REPAIR_QUOTE', label: 'Repair quote' },
  { key: 'IN_REPAIR', label: 'In repair' },
  { key: 'CLAIM_FILED', label: 'Sent to insurance' },
  { key: 'RESOLVED', label: 'Closed' },
];

/** One accident: what happened, who had the car, and how far it is. A press on a stage saves it. */
export function AccidentCard({ accident: a, level, busy, onStage }: { accident: Accident; level: string; busy: boolean; onStage: (next: AccidentStatus) => void }) {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const locale = useLocale();
  const { can } = useAuth();
  const may = can('fleet.manage');
  const now = Math.max(0, STAGES.findIndex((s) => s.key === a.status));
  const client = a.booking?.customer;
  const name = client ? `${client.firstName} ${client.lastName}` : '';
  const lines: [string, string][] = [
    ['Date', formatDate(a.occurredAt, locale)],
    ['How bad', tx(level)],
    ...(a.location ? [['Place', a.location] as [string, string]] : []),
    ...(a.estimatedCost != null ? [['Estimated cost', `${format.number(Number(a.estimatedCost))} ${tx('MAD')}`] as [string, string]] : []),
    ...(a.thirdParty ? [['Other people involved', tx('Yes')] as [string, string]] : []),
  ];

  return (
    <Card className="space-y-6 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground"><bdi>{a.car.brand} {a.car.model}</bdi></h2>
        <p className="text-sm text-text-muted"><bdi>{a.car.licensePlate}</bdi></p>
        <p className="mt-3 text-foreground"><bdi>{a.description}</bdi></p>
      </div>

      <dl className="space-y-2 text-sm">
        {lines.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-text-muted">{tx(k)}</dt>
            <dd dir="auto" className="text-end font-medium text-foreground">{v}</dd>
          </div>
        ))}
      </dl>

      {client && a.booking && (
        <div className="rounded-2xl bg-surface-raised p-4">
          <p className="mb-3 text-sm font-medium text-foreground">{tx('This client had the car')}</p>
          <div className="flex items-center gap-3">
            <Avatar name={name} size={40} />
            <div className="min-w-0 flex-1">
              <p dir="auto" className="truncate font-semibold text-foreground">{name}</p>
              <p className="text-sm text-text-muted">{dates.short(a.booking.startDate)} – {dates.short(a.booking.endDate)}</p>
            </div>
            {client.phone && (
              <a href={`tel:${client.phone}`} aria-label={`${tx('Call')} ${name}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-hairline bg-surface text-foreground hover:border-primary">
                <Phone className="h-4 w-4" />
              </a>
            )}
          </div>
          {can('booking.view') && <Link href={`/dashboard/bookings?booking=${a.booking.id}`} className="mt-2 flex min-h-10 items-center text-sm font-semibold text-primary hover:underline">{tx('Open the booking')}</Link>}
        </div>
      )}

      <div>
        <h3 className="font-semibold text-foreground">{tx('Progress')}</h3>
        {may && <p className="text-sm text-text-muted">{tx('Press the stage where you are now.')}</p>}
        <ol className="mt-3 space-y-1">
          {STAGES.map((s, i) => (
            <li key={s.key}>
              <button
                type="button"
                disabled={!may || busy || i === now}
                aria-current={i === now ? 'step' : undefined}
                onClick={() => onStage(s.key)}
                className={cn('flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-start transition-colors enabled:hover:bg-foreground/5', i === now && 'bg-primary/10')}
              >
                <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs', i < now || a.status === 'RESOLVED' ? 'border-success bg-success text-surface' : i === now ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-text-muted')}>
                  {i < now || a.status === 'RESOLVED' ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className={cn('text-sm', i === now ? 'font-semibold text-foreground' : i < now ? 'text-foreground' : 'text-text-muted')}>{tx(s.label)}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      {can('work_order.manage') && a.status !== 'RESOLVED' && (
        <Link href={`/dashboard/work-orders?car=${a.carId}`} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-foreground/5">
          <Wrench className="h-4 w-4 shrink-0" />{tx('New repair')}
        </Link>
      )}
    </Card>
  );
}
