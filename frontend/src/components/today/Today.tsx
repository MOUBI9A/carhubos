"use client";

import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Phone } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import type { Agenda, Visit } from './agenda';

export const link = 'inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline underline-offset-4';

export function Heading({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
      {children}
    </div>
  );
}

/** A number that asks for something. Quiet when there is nothing to do. */
export function TodoTile({ href, icon: Icon, label, count, note, tone }: {
  href: string; icon: React.ElementType; label: string; count: number; note?: string; tone: 'primary' | 'info' | 'success' | 'warning' | 'danger';
}) {
  const colour = { primary: 'text-primary bg-primary/10', info: 'text-info bg-info/10', success: 'text-success bg-success/10', warning: 'text-warning bg-warning/10', danger: 'text-danger bg-danger/10' }[tone];
  return (
    <Link
      href={href}
      className="group flex flex-col gap-3 rounded-2xl border border-hairline bg-surface p-4 shadow-soft transition-colors hover:border-primary/50 sm:gap-4"
    >
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', count > 0 ? colour : 'bg-surface-raised text-text-faint')}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="block min-w-0">
        <span className={cn('block text-3xl font-semibold leading-none tracking-tight', count > 0 ? 'text-foreground' : 'text-text-faint')}>{count}</span>
        <span className="mt-2 block">
          <span className="block text-sm font-medium text-foreground">{label}</span>
          {note && <span className="block text-xs text-text-muted">{note}</span>}
        </span>
      </span>
    </Link>
  );
}

function VisitRow({ visit, day, tag }: { visit: Visit; day?: string; tag?: React.ReactNode }) {
  const tx = useTx();
  return (
    <li className="flex items-center gap-3 py-3">
      <Link href={`/dashboard/bookings?booking=${visit.id}`} className="group flex min-w-0 flex-1 items-center gap-3">
        <CarPhoto src={visit.imageUrl} alt="" rounded="rounded-lg" className="w-16 shrink-0" />
        <span className="min-w-0">
          <span dir="auto" className="block truncate text-sm font-semibold text-foreground group-hover:text-primary">{visit.client}</span>
          <span dir="auto" className="block truncate text-sm text-text-muted">{visit.car}</span>
          {(day || tag) && <span className="mt-0.5 flex items-center gap-2 text-xs text-text-faint">{day}{tag}</span>}
        </span>
      </Link>
      <a
        href={`tel:${visit.phone}`}
        aria-label={`${tx('Call')} ${visit.client}`}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-hairline text-text-muted hover:border-primary/50 hover:text-primary"
      >
        <Phone className="h-4 w-4" />
      </a>
    </li>
  );
}

/** The cars to hand over and to take back today, with one tap to call the client. */
export function TodayCard({ agenda }: { agenda: Agenda }) {
  const tx = useTx();
  const dates = useDates();
  const nothingToday = agenda.pickups.length + agenda.returns.length + agenda.late.length === 0;
  return (
    <Card className="p-5 sm:p-6">
      <Heading title={nothingToday ? tx('Next cars to prepare') : tx('Today')}>
        <Link href="/dashboard/bookings" className={link}>{tx('Open the calendar')}</Link>
      </Heading>
      {nothingToday && (
        <p className="flex items-center gap-2 text-sm text-text-muted">
          <CheckCircle2 className="h-4 w-4 text-success" />
          {tx('No car leaves or comes back today.')}
        </p>
      )}
      {agenda.late.length > 0 && (
        <>
          <h3 className="text-sm font-semibold text-danger">{tx('Late: call the client')}</h3>
          <ul className="divide-y divide-hairline">
            {agenda.late.map((v) => <VisitRow key={v.id} visit={v} day={`${tx('Planned')}: ${dates.medium(v.endDate)}`} />)}
          </ul>
        </>
      )}
      <div className={cn('grid gap-x-8 gap-y-4', agenda.pickups.length > 0 && agenda.returns.length > 0 && 'md:grid-cols-2', agenda.late.length > 0 && 'mt-4')}>
        {agenda.pickups.length > 0 && (
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><ArrowUpRight className="h-4 w-4 text-info" />{tx('Give these cars')}</h3>
            <ul className="divide-y divide-hairline">{agenda.pickups.map((v) => <VisitRow key={v.id} visit={v} />)}</ul>
          </div>
        )}
        {agenda.returns.length > 0 && (
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><ArrowDownLeft className="h-4 w-4 text-success" />{tx('Take these cars back')}</h3>
            <ul className="divide-y divide-hairline">{agenda.returns.map((v) => <VisitRow key={v.id} visit={v} />)}</ul>
          </div>
        )}
      </div>
      {nothingToday && agenda.next.length > 0 && (
        <ul className="mt-2 grid gap-x-8 divide-y divide-hairline md:grid-cols-2 md:divide-y-0">
          {agenda.next.map((v) => <VisitRow key={v.id} visit={v} day={dates.medium(v.startDate)} />)}
        </ul>
      )}
    </Card>
  );
}
