"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { CheckCircle2, Loader2, Plus } from 'lucide-react';
import api from '@/lib/api';
import { Can } from '@/components/Can';
import { Figures, PageHead } from '@/components/PageHead';
import { NewBookingModal } from '@/components/booking/NewBookingWindow';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { useToast } from '@/lib/contexts/ToastContext';
import { count } from '@/lib/numbers';
import { CAR_KIND, word } from '@/lib/words';
import { useTx } from '@/i18n/tx';
import { WaitingForm } from './WaitingForm';
import { WaitingRow } from './WaitingRow';
import type { Waiting } from './types';

/** Clients who wanted a car when none was free. The ones who can have a car now are first. */
export default function WaitingListPage() {
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const router = useRouter();
  const { showToast } = useToast();
  const [list, setList] = useState<Waiting[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [booking, setBooking] = useState<Waiting | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api.get<Waiting[]>('/refusal-logs').then(
        ({ data }) => setList(data),
        () => {
          setList((now) => now ?? []);
          showToast('danger', tx('Connection problem'), tx('Please try again.'));
        },
      ),
    [showToast, tx],
  );
  useEffect(() => void load(), [load]);

  const mark = async (item: Waiting, status: 'RECOVERED' | 'LOST') => {
    setBusy(item.id);
    try {
      await api.patch(`/refusal-logs/${item.id}/status`, { status });
      setList((now) => now?.map((r) => (r.id === item.id ? { ...r, status } : r)) ?? null);
      if (status === 'LOST') showToast('info', tx('Removed from the list.'), item.customerName);
    } catch {
      showToast('danger', tx('Not saved'), tx('Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  if (!list) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const rank = (r: Waiting) => (r.freeCars === null ? 2 : r.freeCars > 0 ? 0 : 1);
  const waiting = list.filter((r) => r.status === 'WAITING').sort((a, b) => rank(a) - rank(b) || a.requestedStartDate.localeCompare(b.requestedStartDate));
  const won = list.filter((r) => r.status === 'RECOVERED');
  const canHaveOne = waiting.filter((r) => r.freeCars).length;

  return (
    <div className="space-y-8 pb-20">
      <PageHead title={t('waitlist')} text={tx('Clients who asked for a car when none was free')}>
        <Can right="customer.manage"><Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" />{tx('Add a client')}</Button></Can>
      </PageHead>

      <Figures
        label={tx('Waiting list')}
        items={[
          { label: tx('Clients waiting'), dot: 'bg-warning', value: waiting.length },
          { label: tx('Can have a car now'), dot: 'bg-success', value: canHaveOne },
          { label: tx('Money you could still earn'), value: count(waiting.reduce((sum, r) => sum + r.potentialRevenue, 0)), unit: tx('MAD') },
        ]}
      />

      <section className="space-y-4">
        <h2 className="text-base font-semibold text-foreground">{tx('Waiting now')}</h2>
        {waiting.length === 0 ? (
          <EmptyState icon={CheckCircle2} title={tx('Nobody is waiting')} description={tx('Every request has been answered.')} />
        ) : (
          <Card padding="none" className="overflow-hidden">
            <ul className="divide-y divide-hairline">
              {waiting.map((item) => <WaitingRow key={item.id} item={item} busy={busy === item.id} onBook={() => setBooking(item)} onLost={() => mark(item, 'LOST')} />)}
            </ul>
          </Card>
        )}
      </section>

      {won.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-base font-semibold text-foreground">{tx('Won back')}</h2>
          <Card padding="none" className="overflow-hidden">
            <ul className="divide-y divide-hairline">
              {won.map((item) => (
                <li key={item.id} className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
                  <Avatar name={item.customerName} size={32} />
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block truncate text-sm font-medium text-foreground">{item.customerName}</span>
                    <span className="block text-sm text-text-muted">{tx(word(CAR_KIND, item.requestedCarType))}</span>
                  </span>
                  <span className="tabular text-sm text-text-muted">{count(item.potentialRevenue)} {tx('MAD')}</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {adding && <WaitingForm onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void load(); }} />}
      <NewBookingModal
        isOpen={!!booking}
        onClose={() => setBooking(null)}
        onCreated={async (id) => {
          if (booking) await mark(booking, 'RECOVERED');
          router.push(`/dashboard/bookings?booking=${id}`);
        }}
        initial={booking ? { startDate: booking.requestedStartDate.slice(0, 10), endDate: booking.requestedEndDate.slice(0, 10), person: { name: booking.customerName, phone: booking.customerPhone } } : undefined}
      />
    </div>
  );
}
