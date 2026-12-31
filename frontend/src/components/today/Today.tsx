"use client";

import { IntentLink as Link } from '@/components/ui/IntentLink';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, MapPin, Phone } from 'lucide-react';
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
      className="group relative flex flex-col gap-3 rounded-2xl border border-hairline bg-surface p-3 shadow-soft transition-colors hover:border-primary/50 sm:gap-4 sm:p-4"
    >
      {/* Phones: three small tiles side by side, so the day's cars come sooner. */}
      <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg max-sm:absolute max-sm:end-2.5 max-sm:top-2.5 sm:h-10 sm:w-10 sm:rounded-xl', count > 0 ? colour : 'bg-surface-raised text-text-faint')}>
        <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
      </span>
      <span className="block min-w-0">
        <span className={cn('block text-2xl font-semibold leading-none tracking-tight sm:text-3xl', count > 0 ? 'text-foreground' : 'text-text-faint')}>{count}</span>
        <span className="mt-1.5 block sm:mt-2">
          <span className="block text-xs font-medium leading-snug text-foreground sm:text-sm">{label}</span>
          {note && <span className="block text-xs text-text-muted">{note}</span>}
        </span>
      </span>
    </Link>
  );
}

function VisitRow({ visit, day, tag }: { visit: Visit; day?: string; tag?: React.ReactNode }) {
  const tx = useTx();
  return (
    <li className="flex min-w-0 items-center gap-3 py-3">
      <Link href={`/dashboard/bookings?booking=${visit.id}`} className="group flex min-w-0 flex-1 items-center gap-3">
        <CarPhoto src={visit.imageUrl} alt="" rounded="rounded-lg" className="w-16 shrink-0" />
        <span className="min-w-0 flex-1">
          <span dir="auto" className="block truncate text-sm font-semibold text-foreground group-hover:text-primary">{visit.client}</span>
          <span dir="auto" className="block truncate text-sm text-text-muted">{visit.car}</span>
          {(visit.time || visit.place) && (
            <span dir="auto" className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-medium text-foreground">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="min-w-0 truncate">{[visit.time, visit.place].filter(Boolean).join(', ')}</span>
            </span>
          )}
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
            {agenda.late.map((v) => <VisitRow key={v.id} visit={v} day={`${tx('Should be back')}: ${dates.medium(v.endDate)}`} />)}
          </ul>
        </>
      )}
      <div className={cn('grid gap-x-8 gap-y-4', agenda.pickups.length > 0 && agenda.returns.length > 0 && 'md:grid-cols-2', agenda.late.length > 0 && 'mt-4')}>
        {agenda.pickups.length > 0 && (
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><ArrowUpRight className="h-4 w-4 text-info" />{tx('Give these cars')}</h3>
            <ul className="divide-y divide-hairline">{agenda.pickups.map((v) => <VisitRow key={v.id} visit={v} />)}</ul>
          </div>
        )}
        {agenda.returns.length > 0 && (
          <div className="min-w-0">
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
