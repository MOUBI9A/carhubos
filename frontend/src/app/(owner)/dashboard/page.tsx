"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormatter } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, BellRing, CheckCircle2, ChevronRight, Clock, FileWarning, Phone, Plus,
  RefreshCw, UserPlus, Users, Wallet, X,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Avatar } from '@/components/ui/Avatar';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { Skeleton } from '@/components/ui/Skeleton';
import { ChartCard, ColumnChart, SplitBar, type ChartPoint } from '@/components/charts';
import { NewBookingModal } from '@/components/booking/NewBookingModal';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { cn } from '@/lib/utils';
import { commandCentreKeys, useCommandCentre, type CommandCentreData, type Visit } from './useCommandCentre';
import { AutomotiveOperationalPulse } from './components/AutomotiveOperationalPulse';

const PAPER_WORD: Record<string, string> = {
  INSURANCE: 'Insurance',
  'TECHNICAL INSPECTION': 'Technical inspection',
  VIGNETTE: 'Tax sticker',
  'CARTE GRISE': 'Registration card',
};

const ACTIVITY_TEXT: Record<string, string> = {
  'New Booking': 'New booking created',
  'Booking Status Changed': 'Booking updated',
  'Car Added': 'Car added',
  'Car Updated': 'Car updated',
  'Price Updated': 'Price updated',
  'Car Removed': 'Car removed',
  'ONBOARDING COMPLETED': 'Agency opened',
};

type Paper = CommandCentreData['guardianBlocks'][number];

const link = 'text-sm font-semibold text-primary hover:underline underline-offset-4';

function Heading({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
      {children}
    </div>
  );
}

/** A number that asks for something. Quiet when there is nothing to do. */
function TodoTile({ href, icon: Icon, label, count, note, tone }: {
  href: string; icon: React.ElementType; label: string; count: number; note?: string; tone: 'primary' | 'info' | 'success' | 'warning' | 'danger';
}) {
  const colour = { primary: 'text-primary bg-primary/10', info: 'text-info bg-info/10', success: 'text-success bg-success/10', warning: 'text-warning bg-warning/10', danger: 'text-danger bg-danger/10' }[tone];
  return (
    <Link
      href={href}
      className="group flex items-center gap-3 rounded-2xl border border-hairline bg-surface p-4 shadow-soft transition-colors hover:border-primary/50 sm:flex-col sm:items-start sm:gap-4"
    >
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', count > 0 ? colour : 'bg-surface-raised text-text-faint')}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="flex min-w-0 flex-1 items-center justify-between gap-3 sm:block">
        <span className={cn('block text-2xl font-semibold leading-none tracking-tight sm:text-3xl', count > 0 ? 'text-foreground' : 'text-text-faint')}>{count}</span>
        <span className="block text-end sm:mt-2 sm:text-start">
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
          <span className="block truncate text-sm font-semibold text-foreground group-hover:text-primary">{visit.client}</span>
          <span className="block truncate text-sm text-text-muted">{visit.car}</span>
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

const PERIODS = [7, 14, 30] as const;

function MoneyCard({ data }: { data: CommandCentreData }) {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(14);
  const rows = data.dailyIntensity.slice(-days);
  const total = rows.reduce((n, d) => n + d.revenue, 0);
  const points: ChartPoint[] = rows.map((d) => ({
    label: days === 7 ? dates.weekday(d.date) : dates.dayNumber(d.date),
    title: dates.long(d.date),
    values: [d.revenue],
    note: d.bookings > 0 ? `${tx('New bookings')}: ${d.bookings}` : undefined,
  }));
  return (
    <ChartCard
      title={tx('Money received')}
      subtitle={`${format.number(Math.round(total))} MAD ${tx('in the last')} ${days} ${tx('days')}`}
      series={[{ name: tx('Money received') }]}
      data={points}
      unit="MAD"
      firstColumn={tx('Day')}
      actions={
        <div role="group" aria-label={tx('Days shown')} className="flex rounded-lg border border-hairline p-0.5">
          {PERIODS.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={days === n}
              onClick={() => setDays(n)}
              className={cn('h-8 rounded-md px-2.5 text-sm font-medium', days === n ? 'bg-primary/10 text-primary' : 'text-text-muted hover:text-foreground')}
            >
              {n} {tx('days')}
            </button>
          ))}
        </div>
      }
    >
      <ColumnChart data={points} series={[{ name: tx('Money received') }]} unit="MAD" label={tx('Money received')} />
    </ChartCard>
  );
}

function FleetNow({ data }: { data: CommandCentreData }) {
  const tx = useTx();
  const f = data.fleet;
  const parts = [
    { name: tx('On rent'), value: f.rented, color: 'var(--color-primary)' },
    { name: tx('Free'), value: f.available, color: 'var(--color-success)' },
    { name: tx('In repair'), value: f.maintenance, color: 'var(--color-warning)' },
    { name: tx('Out of service'), value: f.outOfService, color: 'var(--color-danger)' },
  ];
  return (
    <Card className="p-5 sm:p-6">
      <Heading title={tx('Your cars now')}>
        <Link href="/dashboard/fleet" className={link}>{tx('See all')}</Link>
      </Heading>
      <SplitBar parts={parts} label={tx('Your cars now')} />
      <ul className="mt-5 space-y-3">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-3 text-sm">
            <span className="h-3 w-3 rounded-[3px]" style={{ background: p.color }} />
            <span className="flex-1 text-text-muted">{p.name}</span>
            <span className="font-semibold tabular text-foreground">{p.value}</span>
          </li>
        ))}
        <li className="flex items-center gap-3 border-t border-hairline pt-3 text-sm">
          <span className="flex-1 font-medium text-foreground">{tx('All cars')}</span>
          <span className="font-semibold tabular text-foreground">{f.total}</span>
        </li>
      </ul>
    </Card>
  );
}

export default function HomePage() {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user, role } = useAuth();
  const { data, isLoading, error, refetch } = useCommandCentre();
  const [booking, setBooking] = useState<{ newClient?: boolean } | null>(null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [welcome, setWelcome] = useState(true);
  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => setHour(new Date().getHours()), []);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-72" />
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-2xl sm:h-36" />)}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-96 rounded-2xl lg:col-span-2" />
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 text-center">
        <AlertTriangle className="h-10 w-10 text-danger" />
        <div>
          <p className="text-lg font-semibold text-foreground">{tx('Connection problem')}</p>
          <p className="mt-1 text-sm text-text-muted">{tx('Please check your internet and try again.')}</p>
        </div>
        <Button variant="outline" onClick={refetch}><RefreshCw className="h-4 w-4" /> {tx('Try again')}</Button>
      </div>
    );
  }

  const { agenda } = data;
  const today = data.dailyIntensity[data.dailyIntensity.length - 1]?.date ?? '';
  const owner = role === 'OWNER';
  const isNew = data.activeRentals === 0 && data.starAsset?.totalRevenue === 0 && agenda.requests === 0;
  const greeting = hour === null ? 'Hello' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const plan: ChartPoint[] = data.nextTwoWeeks.map((d) => ({ label: dates.dayNumber(d.date), title: dates.long(d.date), values: [d.carsOut] }));
  const nothingToday = agenda.pickups.length + agenda.returns.length + agenda.late.length === 0;
  const daysLeft = (p: Paper) => (/^\d+ DAYS LEFT$/.test(p.risk) ? `${parseInt(p.risk, 10)} ${tx('days left')}` : tx('expired'));

  const addRenewalTask = async (p: Paper) => {
    try {
      await api.post('/tasks', {
        title: `${tx('Renew')}: ${tx(PAPER_WORD[p.type] ?? p.type)} – ${p.car}`,
        description: p.plate,
        priority: p.severity === 'danger' ? 'URGENT' : 'HIGH',
      });
      setPaper(null);
      showToast('success', tx('Task added'), p.car);
    } catch {
      showToast('danger', tx('The task was not saved'), tx('Please try again.'));
    }
  };

  return (
    <div className="space-y-6 pb-10 lg:space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
            {tx(greeting)}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}
          </h1>
          <p className="mt-1 text-sm text-text-muted first-letter:uppercase">{today && dates.long(today)}</p>
        </div>
        <Button size="lg" onClick={() => setBooking({})}>
          <Plus className="h-5 w-5" />
          {tx('New booking')}
        </Button>
      </header>

      {welcome && isNew && (
        <Card className="relative p-5 sm:p-6">
          <button type="button" aria-label={tx('Close')} onClick={() => setWelcome(false)} className="absolute end-3 top-3 rounded-lg p-2 text-text-faint hover:bg-surface-raised hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
          <h2 className="pe-10 text-lg font-semibold text-foreground">{tx('Your agency is ready. What do you want to do first?')}</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={() => setBooking({})}><Plus className="h-4 w-4" />{tx('Create first booking')}</Button>
            <Button variant="outline" onClick={() => setBooking({ newClient: true })}><UserPlus className="h-4 w-4" />{tx('Add client')}</Button>
            <Button variant="outline" onClick={() => router.push('/dashboard/fleet')}><Plus className="h-4 w-4" />{tx('Add car')}</Button>
            {owner && <Button variant="outline" onClick={() => router.push('/dashboard/staff')}><Users className="h-4 w-4" />{tx('Invite team')}</Button>}
          </div>
        </Card>
      )}

      {/* What needs you now */}
      <section aria-label={tx('To do')}>
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <TodoTile href="/dashboard/bookings" icon={BellRing} label={tx('Bookings to accept')} count={agenda.requests} tone="warning" />
          <TodoTile href="/dashboard/bookings" icon={ArrowUpRight} label={tx('Cars leave today')} count={agenda.pickups.length} tone="info" />
          <TodoTile href="/dashboard/bookings" icon={ArrowDownLeft} label={tx('Cars come back today')} count={agenda.returns.length} tone="success" />
          <TodoTile href="/dashboard/bookings" icon={Clock} label={tx('Cars are late')} count={agenda.late.length} tone="danger" />
          <TodoTile
            href={owner ? '/dashboard/finance' : '/dashboard/bookings'}
            icon={Wallet}
            label={tx('Payments to check')}
            note={agenda.paymentsToCheck.amount > 0 ? `${format.number(Math.round(agenda.paymentsToCheck.amount))} MAD` : undefined}
            count={agenda.paymentsToCheck.count}
            tone="primary"
          />
          <TodoTile href={owner ? '/dashboard/vault' : '/dashboard/fleet'} icon={FileWarning} label={tx('Papers to renew')} count={data.guardianBlocks.length} tone="danger" />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3 lg:gap-8">
        <div className="min-w-0 space-y-6 lg:col-span-2 lg:space-y-8">
          {/* Today */}
          <Card className="p-5 sm:p-6">
            <Heading title={nothingToday ? tx('Next cars to prepare') : tx('Today')}>
              <Link href="/dashboard/bookings" className={link}>{tx('Open the calendar')}</Link>
            </Heading>
            {nothingToday && <p className="flex items-center gap-2 text-sm text-text-muted"><CheckCircle2 className="h-4 w-4 text-success" />{tx('No car leaves or comes back today.')}</p>}
            {agenda.late.length > 0 && (
              <>
                <h3 className="text-sm font-semibold text-danger">{tx('Late: call the client')}</h3>
                <ul className="divide-y divide-hairline">{agenda.late.map((v) => <VisitRow key={v.id} visit={v} day={`${tx('Planned')}: ${dates.medium(v.endDate)}`} />)}</ul>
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

          <MoneyCard data={data} />

          <ChartCard
            title={tx('Next 14 days')}
            subtitle={tx('Cars with clients, day by day. The low days are the ones to fill.')}
            series={[{ name: tx('Cars with clients') }]}
            data={plan}
            firstColumn={tx('Day')}
          >
            <ColumnChart data={plan} series={[{ name: tx('Cars with clients') }]} unit={`${tx('of')} ${data.fleet.total}`} height={200} whole label={tx('Next 14 days')} />
          </ChartCard>

          <AutomotiveOperationalPulse />
        </div>

        <div className="min-w-0 space-y-6 lg:space-y-8">
          <Card className="p-5 sm:p-6">
            <h2 className="text-sm font-medium text-text-muted">{tx('Money received this month')}</h2>
            <p className="mt-2 text-4xl font-semibold tracking-tight text-foreground">
              {format.number(Math.round(data.revenue.mtd))} <span className="text-lg font-normal text-text-muted">MAD</span>
            </p>
            <p className={cn('mt-2 text-sm font-medium', data.revenue.growth >= 0 ? 'text-success' : 'text-danger')}>
              {data.revenue.growth >= 0 ? '+' : '−'}{Math.abs(data.revenue.growth)}%{' '}
              <span className="font-normal text-text-muted">{tx('than the same days last month')}</span>
            </p>
          </Card>

          <FleetNow data={data} />

          <Card className="p-5 sm:p-6">
            <Heading title={tx('Papers to renew')}>
              {owner && data.guardianBlocks.length > 0 && <Link href="/dashboard/vault" className={link}>{tx('See all')}</Link>}
            </Heading>
            {data.guardianBlocks.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-text-muted"><CheckCircle2 className="h-4 w-4 text-success" />{tx('All car papers are valid')}</p>
            ) : (
              <ul className="-mx-2">
                {data.guardianBlocks.slice(0, 5).map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => setPaper(p)} className="group flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start hover:bg-surface-raised">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-foreground">{p.car}</span>
                        <span className="block truncate text-sm text-text-muted">{tx(PAPER_WORD[p.type] ?? p.type)}</span>
                      </span>
                      <span className={cn('shrink-0 rounded-md px-2 py-1 text-xs font-medium', p.severity === 'danger' ? 'bg-danger/10 text-danger' : 'bg-warning/10 text-warning')}>{daysLeft(p)}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-text-faint rtl:rotate-180" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {data.starAsset && data.starAsset.totalRevenue > 0 && (
            <Link href={`/dashboard/fleet/${data.starAsset.id}`} className="block overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft transition-colors hover:border-primary/50">
              <CarPhoto src={data.starAsset.imageUrl} alt="" plate={data.starAsset.plate} rounded="rounded-none" />
              <span className="block p-5">
                <span className="block text-sm text-text-muted">{tx('Best earning car')}</span>
                <span className="mt-0.5 block text-lg font-semibold text-foreground">{data.starAsset.brand} {data.starAsset.model}</span>
                <span className="mt-1 block text-sm text-text-muted">{tx('Total earned')}: <strong className="font-semibold text-foreground">{format.number(Math.round(data.starAsset.totalRevenue))} MAD</strong></span>
              </span>
            </Link>
          )}

          <Card className="p-5 sm:p-6">
            <Heading title={tx('Recent activity')} />
            {data.liveActivity.length === 0 ? (
              <p className="text-sm text-text-muted">{tx('No recent activity')}</p>
            ) : (
              <ul className="space-y-4">
                {data.liveActivity.slice(0, 6).map((a) => (
                  <li key={a.id} className="flex items-center gap-3">
                    <Avatar name={a.user} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{tx(ACTIVITY_TEXT[a.action] ?? a.action)}</span>
                      <span className="block truncate text-xs text-text-muted">{a.user}</span>
                    </span>
                    <span className="shrink-0 text-xs text-text-faint">{a.time === 'Just now' ? tx('Just now') : a.time}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <NewBookingModal
        isOpen={!!booking}
        initial={booking ?? undefined}
        onClose={() => setBooking(null)}
        onCreated={() => queryClient.invalidateQueries({ queryKey: commandCentreKeys.all })}
      />

      <Modal isOpen={!!paper} onClose={() => setPaper(null)} title={tx('Paper to renew')} description={paper ? `${paper.car}, ${paper.plate}` : undefined} size="sm">
        {paper && (
          <div className="space-y-5">
            <p className={cn('rounded-xl p-4 text-sm text-foreground', paper.severity === 'danger' ? 'bg-danger/10' : 'bg-warning/10')}>
              <strong className="font-semibold">{tx(PAPER_WORD[paper.type] ?? paper.type)}, {daysLeft(paper)}.</strong>{' '}
              {paper.severity === 'danger' ? tx('This paper has ended. The car cannot be booked until you renew it.') : tx('This paper ends soon. Renew it, or the car can no longer be booked.')}
            </p>
            <Button className="w-full" onClick={() => router.push(`/dashboard/fleet/${paper.carId}`)}>{tx('Open the car and add the new paper')}</Button>
            <Button variant="outline" className="w-full" onClick={() => addRenewalTask(paper)}>{tx('Remind the team (add a task)')}</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
