"use client";

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useFormatter } from '@/i18n/format';
import { Download, Mail, MessageCircle, ReceiptText, RefreshCw } from 'lucide-react';
import { Can } from '@/components/Can';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { downloadBill } from '@/lib/bills';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { fill, whatsappLink } from '@/lib/site';
import { Part } from './Part';
import type { Booking } from './types';

type State = {
  bill: { id: string; number: string; total: number; client: string; link: string } | null;
  total: number;
  changed: boolean;
  buyer: { name: string; address: string; ice: string };
  /** The agency wrote its ICE number. */
  ready: boolean;
  cancelled: boolean;
};
const field = 'mt-1 h-12 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** The invoice of a booking: make it, send it, download it. */
export function BillBox({ booking }: { booking: Booking }) {
  const { can } = useAuth();
  return can('payment.record') ? <Box booking={booking} /> : null;
}

function Box({ booking }: { booking: Booking }) {
  const tx = useTx();
  const format = useFormatter();
  const { showToast } = useToast();
  const [state, setState] = useState<State | null>(null);
  const [form, setForm] = useState<State['buyer'] | null>(null);
  const [busy, setBusy] = useState<'make' | 'pdf' | 'mail' | null>(null);

  // An extra cost or a longer rental changes the price: look again.
  const { id, totalPrice, status } = booking;
  const load = useCallback(() => api.get<State>(`/bills/booking/${id}`).then((r) => setState(r.data), () => setState(null)), [id]);
  useEffect(() => {
    void load();
  }, [load, totalPrice, status]);
  if (!state || (state.cancelled && !state.bill) || (state.total <= 0 && !state.bill)) return null;

  const { bill, buyer } = state;
  const money = (n: number) => `${format.number(n, { maximumFractionDigits: 2 })} ${tx('MAD')}`;

  const run = async (what: NonNullable<typeof busy>, work: () => Promise<void>) => {
    setBusy(what);
    try {
      await work();
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string } } }).response?.data?.code;
      showToast('danger', tx(code === 'NO_EMAIL' ? 'This client has no email address' : 'It did not work'), tx(code === 'NO_EMAIL' ? 'Write it on the page of the client, or use WhatsApp.' : code === 'NO_EMAILS_LEFT' ? 'The emails of this month are used up.' : 'Check your internet and try again.'));
    } finally {
      setBusy(null);
    }
  };
  const make = (values: State['buyer']) =>
    run('make', async () => {
      const { data } = await api.post<State>('/bills', { bookingId: id, name: values.name.trim(), address: values.address.trim(), ice: values.ice.trim(), replace: !!bill });
      setState(data);
      setForm(null);
      showToast('success', tx('The invoice is ready'), data.bill?.number ?? '');
    });
  const chat = bill && whatsappLink(booking.customer.phone, fill(tx('Hello {name}, here is your invoice: {link}'), { name: booking.customer.firstName, link: bill.link }));

  return (
    <Part name="bill" title="Invoice" status={bill ? <bdi dir="ltr">{bill.number}</bdi> : tx('Not made')} tone={bill && state.changed ? 'todo' : bill ? 'done' : 'plain'}>
      {bill && (
        <>
          <p className="mb-3 flex items-start gap-2 text-sm text-foreground">
            <ReceiptText className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <span><bdi dir="ltr" className="font-semibold">{bill.number}</bdi>, {bill.client}, {money(bill.total)}</span>
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {chat && <a href={chat} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-foreground/5"><MessageCircle className="h-4 w-4 shrink-0" />WhatsApp</a>}
            <Button variant="outline" isLoading={busy === 'mail'} onClick={() => run('mail', async () => { await api.post(`/bills/${bill.id}/send`); showToast('success', tx('The email left'), booking.customer.firstName); })}><Mail className="h-4 w-4" />{tx('Email')}</Button>
            <Button variant="outline" isLoading={busy === 'pdf'} className="max-sm:col-span-2" onClick={() => run('pdf', () => downloadBill(bill))}><Download className="h-4 w-4" />PDF</Button>
          </div>
        </>
      )}

      {bill && state.changed && !form && (
        <div className="mt-3 rounded-xl bg-warning/10 p-4 text-sm text-foreground">
          <p>{fill(tx('The price is now {total}. The invoice still says {old}.'), { total: money(state.total), old: money(bill.total) })}</p>
          <Can right="payment.verify"><Button variant="outline" className="mt-3" isLoading={busy === 'make'} onClick={() => make(buyer)}><RefreshCw className="h-4 w-4" />{tx('Make a new invoice')}</Button></Can>
        </div>
      )}

      {!bill && !form && (
        <Button variant="outline" className="w-full" onClick={() => setForm(buyer)}><ReceiptText className="h-4 w-4" />{tx('Make the invoice')}</Button>
      )}
      {!bill && form && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void make(form); }}>
          <label className="block text-sm text-text-muted">{tx('Name of the client or the company')}<input required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} /></label>
          <label className="block text-sm text-text-muted">{tx('Address (optional)')}<input maxLength={240} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={field} /></label>
          <label className="block text-sm text-text-muted">{tx('ICE number, if it is a company')}<input inputMode="numeric" pattern="[0-9 ]{0,20}" maxLength={20} dir="ltr" value={form.ice} onChange={(e) => setForm({ ...form, ice: e.target.value })} className={`${field} rtl:text-right`} /></label>
          {!state.ready && <p className="rounded-xl bg-warning/10 px-4 py-3 text-sm text-foreground">{tx('The ICE number of your agency is missing.')} <Can right="settings.manage"><Link href="/dashboard/settings#papers" className="font-semibold text-primary">{tx('Write it now')}</Link></Can></p>}
          <p className="text-sm text-text-muted">{tx('Total')}: <b className="font-semibold text-foreground">{money(state.total)}</b></p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="ghost" onClick={() => setForm(null)}>{tx('Cancel')}</Button>
            <Button type="submit" isLoading={busy === 'make'}>{tx('Make the invoice')}</Button>
          </div>
        </form>
      )}
    </Part>
  );
}
