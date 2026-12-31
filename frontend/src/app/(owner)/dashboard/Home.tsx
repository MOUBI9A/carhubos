"use client";

import { EVENT, word } from '@/lib/words';
import { useEffect, useState } from 'react';
import { IntentLink as Link } from '@/components/ui/IntentLink';
import { useRouter } from 'next/navigation';
import { useFormatter } from '@/i18n/format';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, BellRing, Car, CheckCircle2, ChevronRight, Clock, FileWarning, Phone, Plus,
  RefreshCw, UserPlus, Wallet, ArrowRight,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Avatar } from '@/components/ui/Avatar';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { Skeleton } from '@/components/ui/Skeleton';
import { ChartCard, ColumnChart, SplitBar, type ChartPoint } from '@/components/charts';
import { NewBookingModal } from '@/components/booking/NewBookingWindow';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { useDates } from '@/lib/useDates';
import { counted } from '@/i18n/count';
import { fill } from '@/lib/site';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { cn } from '@/lib/utils';
import { commandCentreKeys, useCommandCentre, type CommandCentreData } from './useCommandCentre';
import { Heading, link, TodayCard, TodoTile } from '@/components/today/Today';
import { FirstWeek, firstStepsKey } from '@/components/FirstWeek';
import { Can } from '@/components/Can';
import { MessagesNotice } from '@/components/MessagesNotice';
import { WaitingNotice } from '@/components/WaitingNotice';
import { WebRequestsNotice } from '@/components/WebRequestsNotice';
import { AutomotiveOperationalPulse } from './components/AutomotiveOperationalPulse';

const quick =
  'inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-surface px-2 text-[0.8125rem] font-semibold text-foreground transition-colors hover:border-primary/50 sm:h-12 sm:gap-2 sm:px-4 sm:text-sm';

const PAPER_WORD: Record<string, string> = {
  INSURANCE: 'Insurance',
  'TECHNICAL INSPECTION': 'Technical inspection',
  VIGNETTE: 'Tax sticker',
  'CARTE GRISE': 'Registration card',
};

type Paper = CommandCentreData['guardianBlocks'][number];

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
      empty={tx('No payments in these days.')}
      title={tx('Money received')}
      subtitle={`${format.number(Math.round(total))} ${tx('MAD')} ${tx('in the last')} ${counted(days, tx('days'))}`}
      series={[{ name: tx('Money received') }]}
      data={points}
      unit={tx('MAD')}
      firstColumn={tx('Day')}
      actions={
        <div role="group" aria-label={tx('Days shown')} className="flex rounded-lg border border-hairline p-0.5">
          {PERIODS.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={days === n}
              onClick={() => setDays(n)}
              className={cn('h-10 rounded-md px-3 text-sm font-medium', days === n ? 'bg-primary/10 text-primary' : 'text-text-muted hover:text-foreground')}
            >
              {counted(n, tx('days'))}
            </button>
          ))}
        </div>
      }
    >
      <ColumnChart data={points} series={[{ name: tx('Money received') }]} unit={tx('MAD')} label={tx('Money received')} />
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

/** What waits for an answer, counted while the page was written; `null` = ask. */
export interface Counts { requests: number | null; messages: number | null; waiting: number | null }

export default function HomePage({ first, counts }: { first: CommandCentreData | null; counts: Counts }) {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { user, role } = useAuth();
  const { data, isLoading, error, refetch } = useCommandCentre(first);
  const [booking, setBooking] = useState<{ newClient?: boolean } | null>(null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => setHour(new Date().getHours()), []);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-3 gap-2 sm:gap-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl sm:h-36" />)}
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
  const noPapers = data.carsWithoutPapers ?? 0;
  // A new agency: no money, no booking and no car on the road yet. Empty charts teach nothing.
  const quiet = data.fleet.rented === 0 && data.revenue.mtd === 0 && agenda.requests === 0 && agenda.pickups.length === 0 && agenda.next.length === 0 && data.dailyIntensity.every((d) => !d.bookings && !d.revenue) && data.nextTwoWeeks.every((d) => !d.carsOut);
  const today = data.dailyIntensity[data.dailyIntensity.length - 1]?.date ?? '';
  const owner = role === 'OWNER';
  const greeting = hour === null ? 'Hello' : hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const plan: ChartPoint[] = data.nextTwoWeeks.map((d) => ({ label: dates.dayNumber(d.date), title: dates.long(d.date), values: [d.carsOut] }));
  const daysLeft = (p: Paper) => (/^\d+ DAYS LEFT$/.test(p.risk) ? counted(parseInt(p.risk, 10), tx('days left')) : tx('expired'));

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
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 sm:gap-y-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl md:text-3xl">
            {tx(greeting)}{user?.name ? `${tx(',')} ${user.name.split(' ')[0]}` : ''}
          </h1>
          <p className="mt-0.5 text-sm text-text-muted first-letter:uppercase sm:mt-1">{today && dates.long(today)}</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:gap-3">
          <Can right="customer.manage">
            <Link href="/dashboard/customers?add=1" className={quick}>
              <UserPlus className="h-4 w-4" /> {tx('Add client')}
            </Link>
          </Can>
          <Can right="fleet.manage">
            <Link href="/dashboard/fleet?add=1" className={quick}>
              <Car className="h-4 w-4" /> {tx('Add car')}
            </Link>
          </Can>
          {/* Phones: the same floating button as on every other page. */}
          <Can right="booking.create">
            <Button size="lg" className="float-on-phone" onClick={() => setBooking({})}>
              <Plus className="h-5 w-5" />
              {tx('New booking')}
            </Button>
          </Can>
        </div>
      </header>

      <WebRequestsNotice first={counts.requests} />
      <MessagesNotice first={counts.messages} />
      <WaitingNotice first={counts.waiting} />
      {!!agenda.depositsBack && (
        <Link href="/dashboard/bookings?show=deposit" className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface px-4 py-3 text-sm text-foreground transition-colors hover:border-primary/50 sm:gap-4 sm:px-5 sm:py-4 sm:text-base">
          <Wallet className="h-6 w-6 shrink-0 text-warning" />
          <span className="flex-1 font-semibold">{agenda.depositsBack === 1 ? tx('1 deposit to give back: the car is back') : fill(tx('{n} deposits to give back: the cars are back'), { n: agenda.depositsBack })}</span>
          <ArrowRight className="h-4 w-4 text-primary rtl:rotate-180" />
        </Link>
      )}

      <FirstWeek owner={owner} onBook={() => setBooking({})} />

      {/* What needs you now */}
      <section aria-label={tx('To do')}>
        <div className="grid grid-cols-3 gap-2 sm:gap-3 xl:grid-cols-6">
          <TodoTile href="/dashboard/bookings?show=accept" icon={BellRing} label={tx('Bookings to accept')} count={agenda.requests} tone="warning" />
          <TodoTile href="/dashboard/bookings?show=out" icon={ArrowUpRight} label={tx('Cars leave today')} count={agenda.pickups.length} tone="info" />
          <TodoTile href="/dashboard/bookings?show=back" icon={ArrowDownLeft} label={tx('Cars come back today')} count={agenda.returns.length} tone="success" />
          <TodoTile href="/dashboard/bookings?show=late" icon={Clock} label={tx('Cars are late')} count={agenda.late.length} tone="danger" />
          <TodoTile
            href="/dashboard/finance?show=owe"
            icon={Wallet}
            label={tx('Rentals not paid')}
            note={agenda.owing.amount > 0 ? `${format.number(Math.round(agenda.owing.amount))} ${tx('MAD')}` : undefined}
            count={agenda.owing.count}
            tone="primary"
          />
          <TodoTile href={owner ? '/dashboard/vault' : '/dashboard/fleet'} icon={FileWarning} label={tx('Papers to renew')} count={data.guardianBlocks.length} tone="danger" />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3 lg:gap-8">
        <div className="min-w-0 space-y-6 lg:col-span-2 lg:space-y-8">
          <TodayCard agenda={agenda} />

          {!quiet && <MoneyCard data={data} />}

          {!quiet && <ChartCard
            empty={tx('No car is booked in these days yet.')}
            title={tx('Next 14 days')}
            subtitle={tx('Cars with clients, day by day. The low days are the ones to fill.')}
            series={[{ name: tx('Cars with clients') }]}
            data={plan}
            firstColumn={tx('Day')}
          >
            <ColumnChart data={plan} series={[{ name: tx('Cars with clients') }]} unit={`${tx('of')} ${data.fleet.total}`} height={200} whole label={tx('Next 14 days')} />
          </ChartCard>}

          <AutomotiveOperationalPulse quiet={quiet} />
        </div>

        <div className="min-w-0 space-y-6 lg:space-y-8">
          {!quiet && <Card className="p-5 sm:p-6">
            <h2 className="text-sm font-medium text-text-muted">{tx('Money received this month')}</h2>
            <p className="mt-2 text-4xl font-semibold tracking-tight text-foreground">
              {format.number(Math.round(data.revenue.mtd))} <span className="text-lg font-normal text-text-muted">{tx('MAD')}</span>
            </p>
            {data.revenue.mtd > 0 && data.revenue.growth !== 0 && (
              <p className={cn('mt-2 text-sm font-medium', data.revenue.growth > 0 ? 'text-success' : 'text-danger')}>
                {data.revenue.growth > 0 ? '+' : '−'}{Math.abs(data.revenue.growth)}%{' '}
                <span className="font-normal text-text-muted">{tx('than the same days last month')}</span>
              </p>
            )}
          </Card>}

          <FleetNow data={data} />

          <Card className="p-5 sm:p-6">
            <Heading title={tx('Papers to renew')}>
              {owner && data.guardianBlocks.length > 0 && <Link href="/dashboard/vault" className={link}>{tx('See all')}</Link>}
            </Heading>
            {data.guardianBlocks.length === 0 ? (
              noPapers === 0 && <p className="flex items-center gap-2 text-sm text-text-muted"><CheckCircle2 className="h-4 w-4 text-success" />{tx('All car papers are valid')}</p>
            ) : (
              <ul className="-mx-2">
                {data.guardianBlocks.slice(0, 5).map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => setPaper(p)} className="group flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start hover:bg-surface-raised">
                      <span className="min-w-0 flex-1">
                        <span dir="auto" className="block truncate text-sm font-semibold text-foreground">{p.car}</span>
                        <span dir="auto" className="block truncate text-sm text-text-muted">{tx(PAPER_WORD[p.type] ?? p.type)}</span>
                      </span>
                      <span className={cn('shrink-0 rounded-md px-2 py-1 text-xs font-medium', p.severity === 'danger' ? 'bg-danger/10 text-danger' : 'bg-warning/10 text-warning')}>{daysLeft(p)}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-text-faint rtl:rotate-180" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {noPapers > 0 && (
              <Link href={owner ? '/dashboard/vault' : '/dashboard/fleet'} className={cn('flex items-start gap-3 rounded-xl bg-warning/10 p-4 text-sm text-foreground hover:bg-warning/15', data.guardianBlocks.length > 0 && 'mt-4')}>
                <FileWarning className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <span>
                  <span className="block font-semibold">{noPapers === 1 ? tx('1 car has no papers here yet') : fill(tx('{n} cars have no papers here yet'), { n: noPapers })}</span>
                  <span className="mt-0.5 block text-text-muted">{tx('Add the insurance and the inspection. CarHub warns you before they end.')}</span>
                </span>
              </Link>
            )}
          </Card>

          {data.starAsset && data.starAsset.totalRevenue > 0 && (
            <Link href={`/dashboard/fleet/${data.starAsset.id}`} className="block overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft transition-colors hover:border-primary/50">
              <CarPhoto src={data.starAsset.imageUrl} alt="" plate={data.starAsset.plate} rounded="rounded-none" />
              <span className="block p-5">
                <span className="block text-sm text-text-muted">{tx('Best earning car')}</span>
                <span className="mt-0.5 block text-lg font-semibold text-foreground">{data.starAsset.brand} {data.starAsset.model}</span>
                <span className="mt-1 block text-sm text-text-muted">{tx('Total earned')}: <strong className="font-semibold text-foreground">{format.number(Math.round(data.starAsset.totalRevenue))} {tx('MAD')}</strong></span>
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
                      <span dir="auto" className="block truncate text-sm font-medium text-foreground">{tx(word(EVENT, a.code))}</span>
                      <span dir="auto" className="block truncate text-xs text-text-muted">{a.user}</span>
                    </span>
                    <span className="shrink-0 text-xs text-text-faint">{a.time === 'Just now' ? tx('Just now') : format.relativeTime(new Date(a.at), { now: new Date(), style: 'narrow' })}</span>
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
        onCreated={(id) => {
          void queryClient.invalidateQueries({ queryKey: commandCentreKeys.all });
          void queryClient.invalidateQueries({ queryKey: firstStepsKey });
          router.push(`/dashboard/bookings?booking=${id}`);
        }}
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
