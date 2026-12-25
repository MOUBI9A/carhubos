"use client";

import { useCallback, useEffect, useState } from 'react';
import { Check, Plus, Undo2 } from 'lucide-react';
import { Can } from '@/components/Can';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { count } from '@/lib/numbers';
import { fill } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';
import type { Booking } from './types';

interface Money {
  total: number;
  paid: number;
  /** Written by an agent, not checked yet by the owner or the manager. */
  waiting: number;
  left: number;
  payments: { id: string; ids: string[]; amount: number; type: 'INCOME' | 'REFUND'; method: string; status: 'VERIFIED' | 'PENDING'; date: string }[];
}
export const METHODS: [string, string][] = [['CASH', 'Cash'], ['CARD', 'Card'], ['TRANSFER', 'Bank transfer'], ['CHEQUE', 'Cheque']];
const WORD = Object.fromEntries(METHODS);
const cents = { maximumFractionDigits: 2 };

/** Did the client pay? What is left, and one button to write what the client gives now. */
export function MoneyBox({ booking, onChanged }: { booking: Booking; onChanged: () => void }) {
  const tx = useTx();
  const dates = useDates();
  const { showToast } = useToast();
  const [money, setMoney] = useState<Money | null>(null);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get<Money>(`/payments/booking/${booking.id}`).then(({ data }) => setMoney(data)).catch(() => undefined);
  }, [booking.id]);
  // An extra cost or more days change what is left.
  useEffect(load, [load, booking.totalPrice]);

  const cancelled = booking.status === 'CANCELLED';
  /** What can be written now: what the client still pays, or what goes back after a cancelled booking. */
  const most = money ? (cancelled ? money.paid : money.left) : 0;
  const start = () => {
    setAmount(String(most));
    setMethod('CASH');
    setOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = Math.round(Number(amount.replace(',', '.')) * 100) / 100;
    if (!money || !(value > 0) || value > most) {
      showToast('danger', 'Check the amount', value > 0 ? (cancelled ? 'It is more than what the client paid.' : 'It is more than what is left to pay.') : 'Write an amount in dirhams, for example 500.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post<Money>(`/payments/booking/${booking.id}${cancelled ? '/back' : ''}`, { amount: value, method });
      setMoney(data);
      setOpen(false);
      if (cancelled) showToast('success', 'Money given back', `${count(value, cents)} MAD`);
      else showToast('success', 'Payment saved', data.left > 0 ? fill(tx('{n} MAD left to pay'), { n: count(data.left, cents) }) : tx('Everything is paid'));
      onChanged();
    } catch {
      showToast('danger', 'Not saved', 'Check your connection and try again.');
      load();
    } finally {
      setBusy(false);
    }
  };

  /** An agent wrote it; the owner or the manager has the money in the hand. */
  const confirm = async (ids: string[]) => {
    setBusy(true);
    try {
      for (const id of ids) await api.patch(`/payments/${id}/verify`);
      showToast('success', 'Payment confirmed', '');
      onChanged();
    } catch {
      showToast('danger', 'Not saved', 'Check your connection and try again.');
    } finally {
      setBusy(false);
      load();
    }
  };

  if (!money || (!money.payments.length && (cancelled || money.total <= 0))) return null;
  const done = !cancelled && money.left <= 0;
  const share = money.total > 0 ? Math.min(100, ((money.paid + money.waiting) / money.total) * 100) : 100;

  return (
    <section aria-label={tx('Payment')} className={cn('rounded-2xl border p-4', done ? 'border-success/30 bg-success/5' : 'border-hairline')}>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-sm font-semibold text-foreground">{tx('Payment')}</h3>
        {done ? (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-success"><Check className="h-4 w-4" />{tx('Everything is paid')}</p>
        ) : cancelled ? (
          <p className={cn('text-end text-sm', money.paid > 0 ? 'font-medium text-warning' : 'text-text-muted')}>{money.paid > 0 ? fill(tx('You still have {n} MAD of this client'), { n: count(money.paid, cents) }) : tx('All the money is given back')}</p>
        ) : (
          <p className="text-sm text-text-muted">{tx('Left to pay')} <strong className="ms-1 text-base font-semibold tabular text-foreground">{count(money.left, cents)} MAD</strong></p>
        )}
      </div>
      {!done && !cancelled && money.payments.length > 0 && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-raised" aria-hidden><div className="h-full rounded-full bg-success" style={{ width: `${share}%` }} /></div>
      )}
      {money.payments.length > 0 && (
        <ul className="mt-3 space-y-1.5 text-sm">
          {money.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
              <span className="text-text-muted">
                {dates.short(p.date)}, {tx(p.type === 'REFUND' ? 'Money given back' : (WORD[p.method] ?? 'Cash'))}
                {p.status === 'PENDING' && <span className="ms-2 whitespace-nowrap rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">{tx('To check')}</span>}
              </span>
              <span className="shrink-0 tabular text-foreground">{p.type === 'REFUND' ? '−' : ''}{count(p.amount, cents)} MAD</span>
              {p.status === 'PENDING' && (
                <Can right="payment.verify"><Button variant="outline" size="sm" className="w-full" disabled={busy} onClick={() => confirm(p.ids)}><Check className="h-4 w-4" />{tx('I received this money')}</Button></Can>
              )}
            </li>
          ))}
        </ul>
      )}

      {(cancelled ? money.paid > 0 : !done) && (
        <Can right={cancelled ? 'payment.verify' : 'payment.record'}>
          {!open ? (
            <Button variant="outline" className="mt-3 w-full" onClick={start}>{cancelled ? <Undo2 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{tx(cancelled ? 'Give the money back' : 'The client pays')}</Button>
          ) : (
            <form onSubmit={save} className="mt-4 space-y-3 border-t border-hairline pt-4">
              <label className="block text-sm text-text-muted">
                {tx('How much? (MAD)')}
                <input autoFocus type="number" min={0.01} step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 h-12 w-full rounded-xl border border-border bg-surface px-4 text-lg font-semibold tabular text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
              </label>
              <div role="radiogroup" aria-label={tx('How?')} className="grid grid-cols-2 gap-2">
                {METHODS.map(([key, word]) => (
                  <button key={key} type="button" role="radio" aria-checked={method === key} onClick={() => setMethod(key)} className={cn('min-h-11 rounded-xl border px-3 text-sm font-medium', method === key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface text-foreground hover:border-primary')}>
                    {tx(word)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tx('Back')}</Button>
                <Button type="submit" isLoading={busy}>{tx(cancelled ? 'I gave it back' : 'Save the payment')}</Button>
              </div>
            </form>
          )}
        </Can>
      )}
    </section>
  );
}
