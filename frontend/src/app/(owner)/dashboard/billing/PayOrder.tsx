"use client";

import { useState } from 'react';
import { Copy, Hourglass, Paperclip, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { useFormat } from '@/lib/useFormat';
import { errorText } from '../website/types';
import type { Billing } from './useBilling';

/** The open order: where to send the money, what to write on the transfer, and "I sent it". */
export function PayOrder({ data, onChange, mayPay }: { data: Billing; onChange: (data: Billing) => void; mayPay: boolean }) {
  const tx = useTx();
  const { money, date } = useFormat();
  const { showToast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<'sent' | 'cancel' | null>(null);
  const order = data.order!;
  const { bank } = data;

  const run = async (what: 'sent' | 'cancel', ask: () => Promise<{ data: Billing }>, done: string) => {
    setBusy(what);
    try {
      onChange((await ask()).data);
      setFile(null);
      showToast('success', tx(done), '');
    } catch (err) {
      showToast('danger', tx('It did not work'), tx(errorText(err, 'Check your internet and try again.')));
    } finally {
      setBusy(null);
    }
  };
  const sent = () =>
    run('sent', () => {
      const body = new FormData();
      if (file) body.append('file', file);
      return api.post<Billing>(`/agency/billing/orders/${order.id}/sent`, file ? body : undefined, { timeout: 60_000 });
    }, 'Thank you. We look at our bank account.');
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('success', tx('Copied'), text);
    } catch {
      window.prompt(tx('Copy'), text);
    }
  };

  const what = `${order.plan?.name ?? ''}, ${tx(order.months === 12 ? '1 year' : '1 month')}`;
  if (order.status === 'SENT')
    return (
      <Card className="!border-primary/40">
        <h2 className="flex items-center gap-2.5 text-lg font-semibold text-foreground"><Hourglass className="h-5 w-5 text-primary" />{tx('We are checking your payment')}</h2>
        <p className="mt-2 text-base text-foreground">{what}, <b>{money(order.amount)}</b>. {tx('Reference:')} <bdi dir="ltr" className="font-semibold">{order.reference}</bdi></p>
        <p className="mt-1 text-sm text-text-muted">{tx('A transfer can take 1 or 2 working days. We write to you when the money is here. Your agency works as before.')}</p>
        {order.sentAt && <p className="mt-1 text-sm text-text-muted">{tx('You told us on')} {date(order.sentAt)}.</p>}
      </Card>
    );

  const lines: [string, string | null | undefined][] = [
    ['Reference', order.reference],
    ['Account of', bank?.holder],
    ['Bank', bank?.name],
    ['RIB', bank?.rib],
    ['IBAN', bank?.iban],
    ['SWIFT', bank?.swift],
  ];
  return (
    <Card className="!border-primary/40">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{tx('Pay by bank transfer')}</h2>
          <p className="mt-1 text-sm text-text-muted">{what}</p>
        </div>
        <p className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">{money(order.amount)}</p>
      </div>
      {order.refusedNote && (
        <p role="alert" className="mt-4 rounded-xl bg-warning/10 px-4 py-3 text-sm text-foreground">
          <b>{tx('We did not find your payment.')}</b> {order.refusedNote === 'NOT_FOUND' ? tx('Check the reference and the amount, then tell us again.') : order.refusedNote}
        </p>
      )}
      <dl className="mt-5 divide-y divide-hairline rounded-xl border border-hairline">
        {lines.filter(([, v]) => v).map(([label, value]) => (
          <div key={label} className="flex items-center gap-4 px-4 py-2.5">
            <dt className="w-28 shrink-0 text-sm text-text-muted">{tx(label)}</dt>
            <dd dir="ltr" className="min-w-0 flex-1 text-start font-semibold text-foreground [overflow-wrap:anywhere] rtl:text-right">{value}</dd>
            <button type="button" onClick={() => copy(value!)} aria-label={`${tx('Copy')} ${tx(label)}`} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2.5 text-text-muted hover:bg-surface-raised hover:text-foreground"><Copy className="h-5 w-5" /></button>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-text-muted">{tx('Write the reference on the transfer. Without it we cannot know that the money is yours.')}</p>

      {mayPay ? (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {file ? (
              <span className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl bg-surface-raised ps-4 pe-1 text-sm font-medium text-foreground">
                <Paperclip className="h-4 w-4 shrink-0" /><span dir="auto" className="truncate">{file.name}</span>
                <button type="button" onClick={() => setFile(null)} aria-label={tx('Remove')} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-text-muted hover:text-foreground"><X className="h-4 w-4" /></button>
              </span>
            ) : (
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold hover:border-primary has-focus-visible:ring-2 has-focus-visible:ring-primary">
                <Paperclip className="h-4 w-4" />{tx('Add a photo or PDF of the transfer')}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    if (f.size > 5 * 1024 * 1024) showToast('danger', tx('This file is too big (5 MB at most).'), '');
                    else setFile(f);
                  }}
                />
              </label>
            )}
            <Button size="lg" onClick={sent} isLoading={busy === 'sent'}>{tx('I sent the money')}</Button>
          </div>
          <button type="button" disabled={!!busy} onClick={() => run('cancel', () => api.delete<Billing>(`/agency/billing/orders/${order.id}`), 'The order is cancelled')} className="mt-4 text-sm font-medium text-text-muted hover:text-danger">{tx('I changed my mind: cancel this order')}</button>
        </>
      ) : (
        <p className="mt-4 text-sm text-text-muted">{tx('Only the owner of the agency can pay.')}</p>
      )}
    </Card>
  );
}
