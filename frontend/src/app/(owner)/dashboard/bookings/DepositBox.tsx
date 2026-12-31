"use client";

import { useState } from 'react';
import { useFormatter } from '@/i18n/format';
import { Can } from '@/components/Can';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { fill } from '@/lib/site';
import { METHOD_WORD, MethodPick } from './MethodPick';
import { Part } from './Part';
import type { Booking } from './types';

const field = 'h-12 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary sm:text-sm';

/** The money the client leaves as a guarantee: received, given back, or kept for a damage. */
export function DepositBox({ booking: b, onChanged }: { booking: Booking; onChanged: (part: Partial<Booking>) => void }) {
  const tx = useTx();
  const format = useFormatter();
  const { showToast } = useToast();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState(b.depositMethod || 'CASH');
  const [keeping, setKeeping] = useState(false);
  const [busy, setBusy] = useState(false);
  const money = `${format.number(b.depositAmount)} ${tx('MAD')}`;

  const run = async (work: () => Promise<{ data: Partial<Booking> }>, said: string) => {
    setBusy(true);
    try {
      const { data } = await work();
      setAmount('');
      setKeeping(false);
      showToast('success', tx('Deposit'), said);
      onChanged({ depositAmount: Number(data.depositAmount), depositStatus: data.depositStatus, depositMethod: data.depositMethod });
    } catch {
      showToast('danger', tx('The deposit was not changed'), tx('Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const step = (action: 'HOLD' | 'RETURN' | 'CLAIM') => {
    const extra = Number(amount);
    void run(
      () => api.patch(`/bookings/${b.id}/deposit`, { action, ...(action === 'HOLD' ? { method } : {}), ...(action === 'CLAIM' ? { note: 'Kept from the booking page', ...(extra > 0 ? { claimAmount: extra } : {}) } : {}) }),
      tx(action === 'HOLD' ? 'You have it' : action === 'RETURN' ? 'Given back' : 'Kept'),
    );
  };

  /** `got`: it is in the hand of the agency already; if not, only the amount is written. */
  const take = (got: boolean) => {
    const value = Number(amount);
    if (!(value > 0)) {
      showToast('danger', tx('Check the deposit'), tx('Write an amount in dirhams, for example 5000.'));
      return;
    }
    void run(async () => {
      const written = await api.post<Partial<Booking>>(`/bookings/${b.id}/deposit`, { amount: value, method });
      return got ? api.patch<Partial<Booking>>(`/bookings/${b.id}/deposit`, { action: 'HOLD', method }) : written;
    }, tx(got ? 'You have it' : 'Not received yet'));
  };

  const closed = b.status === 'CANCELLED' || b.status === 'COMPLETED';
  if (b.depositStatus === 'PENDING' && (closed || b.status === 'REQUESTED') && b.depositAmount <= 0) return null;
  const waiting = b.depositStatus === 'PENDING';
  const status = waiting ? (b.depositAmount > 0 ? fill(tx('{n} not received'), { n: money }) : tx('None')) : b.depositStatus === 'HELD' ? fill(tx('You have {n}'), { n: `${money} (${tx(METHOD_WORD[b.depositMethod] ?? 'Cash').toLowerCase()})` }) : `${money}, ${tx(b.depositStatus === 'RETURNED' ? 'given back' : 'kept')}`;

  return (
    <Part name="deposit" title="Deposit" status={status} tone={waiting && b.depositAmount > 0 && !closed && b.status !== 'REQUESTED' ? 'todo' : b.depositStatus === 'HELD' && closed ? 'todo' : waiting ? 'plain' : 'done'}>
      <Can right="deposit.manage" fallback={<p className="text-sm text-text-muted">{status}</p>}>
        {waiting && b.depositAmount <= 0 && !closed && (
          <form onSubmit={(e) => { e.preventDefault(); take(true); }} noValidate className="space-y-3">
            <input type="number" min="0" inputMode="numeric" placeholder="5000" aria-label={tx('Deposit in dirhams')} value={amount} onChange={(e) => setAmount(e.target.value)} className={field} />
            <MethodPick value={method} onChange={setMethod} />
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="submit" isLoading={busy}>{tx('I received the deposit')}</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => take(false)}>{tx('The client gives it later')}</Button>
            </div>
          </form>
        )}
        {waiting && b.depositAmount > 0 && !closed && (
          <div className="space-y-3">
            <MethodPick value={method} onChange={setMethod} />
            <Button className="w-full" isLoading={busy} onClick={() => step('HOLD')}>{tx('I received the deposit')}</Button>
          </div>
        )}
        {b.depositStatus === 'HELD' && !keeping && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" disabled={busy} onClick={() => step('RETURN')}>{tx('Give the deposit back')}</Button>
            <Button variant="outline" disabled={busy} onClick={() => setKeeping(true)}>{tx('Keep the deposit')}</Button>
          </div>
        )}
        {b.depositStatus === 'HELD' && keeping && (
          <div className="space-y-3">
            <p className="text-sm text-text-muted">{tx('Only for damage or unpaid money. You can add an extra amount for the repair.')}</p>
            <input type="number" min="0" inputMode="numeric" placeholder={tx('Extra amount in dirhams (optional)')} aria-label={tx('Extra amount in dirhams (optional)')} value={amount} onChange={(e) => setAmount(e.target.value)} className={field} />
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => setKeeping(false)}>{tx('Back')}</Button>
              <Button variant="danger" disabled={busy} onClick={() => step('CLAIM')}>{tx('Yes, keep it')}</Button>
            </div>
          </div>
        )}
        {!waiting && b.depositStatus !== 'HELD' && <p className="text-sm text-text-muted">{status}</p>}
      </Can>
    </Part>
  );
}
