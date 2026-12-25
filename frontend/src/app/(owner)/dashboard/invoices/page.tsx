"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { Download, FileSpreadsheet, Search, Undo2 } from 'lucide-react';
import { Can } from '@/components/Can';
import { MonthSwitch, today } from '@/components/MonthSwitch';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { downloadBill } from '@/lib/bills';
import { useToast } from '@/lib/contexts/ToastContext';
import { downloadExcel } from '@/lib/excel';
import { fill } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';

type Bill = { id: string; number: string; kind: 'INVOICE' | 'CREDIT'; day: string; bookingId: string; client: string; ice: string | null; car: string; total: number; vat: number; net: number; takenBackBy: string | null };
type Book = { month: string; first: string; rows: Bill[]; totals: { total: number; vat: number; net: number } };

/** Every invoice the agency gave to its clients, month by month. */
export default function InvoicesPage() {
  const tx = useTx();
  const locale = useLocale();
  const dates = useDates();
  const format = useFormatter();
  const { showToast } = useToast();
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [book, setBook] = useState<Book | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<Bill | null>(null);
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const { data } = await api.get<Book>('/bills', { params: { month } });
      if (mine === turn.current) setBook(data);
    } catch {
      if (mine === turn.current) showToast('danger', tx('Connection problem'), tx('Please try again.'));
    }
  }, [month, showToast, tx]);
  useEffect(() => {
    void load();
  }, [load]);

  const ready = book?.month === month;
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = (book?.rows ?? []).filter((r) => words.every((w) => `${r.number} ${r.client} ${r.ice ?? ''} ${r.car}`.toLowerCase().includes(w)));
  const money = (n: number) => format.number(n, { maximumFractionDigits: 2 });
  const signed = (r: Bill, n: number) => (r.kind === 'CREDIT' ? -n : n);

  const act = async (key: string, work: () => Promise<void>) => {
    setBusy(key);
    try {
      await work();
    } catch {
      showToast('danger', tx('It did not work'), tx('Check your internet and try again.'));
    } finally {
      setBusy(null);
    }
  };
  const excel = () => {
    if (!book) return;
    downloadExcel(`${tx('Invoices')} ${book.month}`, [
      [tx('Number'), tx('Day'), tx('Client'), 'ICE', tx('Car'), `${tx('Without VAT')} (MAD)`, `${tx('VAT')} (MAD)`, `${tx('Total')} (MAD)`, tx('Note')],
      ...[...book.rows].reverse().map((r) => [r.number, new Date(`${r.day}T12:00:00Z`), r.client, r.ice, r.car, signed(r, r.net), signed(r, r.vat), signed(r, r.total), r.kind === 'CREDIT' ? tx('Credit note') : r.takenBackBy ? `${tx('Cancelled by')} ${r.takenBackBy}` : '']),
      [tx('Total'), null, null, null, null, book.totals.net, book.totals.vat, book.totals.total, null],
    ], { sheet: tx('Invoices'), totals: 1, rtl: locale === 'ar' });
    showToast('success', tx('The file is ready'), tx('Open the file in Excel or Google Sheets.'));
  };

  return (
    <div className="space-y-6 pb-10">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('Invoices')}</h1>
        <p className="mt-1 text-sm text-text-muted">{tx('The invoices you gave to your clients. You make a new one inside a booking.')}</p>
      </header>

      <section className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline p-3 sm:px-5">
          <MonthSwitch month={month} first={book?.first} onChange={setMonth} />
          <Button variant="outline" onClick={excel} disabled={!ready || !book?.rows.length}><FileSpreadsheet className="h-4 w-4" />{tx('Excel for the accountant')}</Button>
        </div>
        <dl className={cn('grid grid-cols-3 divide-x divide-hairline transition-opacity', !ready && 'opacity-40')}>
          {([['Without VAT', book?.totals.net], ['VAT', book?.totals.vat], ['Total', book?.totals.total]] as const).map(([label, value]) => (
            <div key={label} className="min-w-0 px-3 py-4 sm:px-5">
              <dt className="text-sm text-text-muted">{tx(label)}</dt>
              <dd className="mt-1 text-base font-semibold tabular text-foreground sm:text-2xl">{book ? format.number(value ?? 0, { maximumFractionDigits: 0 }) : '…'} <span className="block text-xs font-normal text-text-muted sm:inline sm:text-sm">MAD</span></dd>
            </div>
          ))}
        </dl>
      </section>

      {!!book?.rows.length && (
        <label className="relative block sm:max-w-sm">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx('Search')} aria-label={tx('Search')} className="h-12 w-full rounded-xl border border-hairline bg-surface pe-3 ps-10 text-sm outline-none placeholder:text-text-faint focus:border-primary" />
        </label>
      )}

      {!book ? (
        <Card padding="none" className="space-y-3 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}</Card>
      ) : rows.length === 0 ? (
        <Card className="py-14 text-center">
          <p className="text-base font-semibold text-foreground">{tx(!ready ? 'One moment…' : query ? 'Nothing found' : 'No invoice in this month')}</p>
          {ready && !query && <p className="mx-auto mt-1 max-w-sm text-sm text-text-muted">{tx('Open a booking and press “Make the invoice”.')}</p>}
        </Card>
      ) : (
        <Card padding="none" className={cn('overflow-hidden transition-opacity', !ready && 'opacity-40')}>
          <ul className="divide-y divide-hairline">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1 basis-40">
                  <p dir="auto" className="truncate text-sm font-semibold text-foreground">{r.client}</p>
                  <p dir="auto" className="truncate text-sm text-text-muted"><bdi dir="ltr">{r.number}</bdi>, {dates.short(r.day)}, {r.car}</p>
                </div>
                {(r.kind === 'CREDIT' || r.takenBackBy) && <span className="rounded-md bg-surface-raised px-2 py-1 text-xs font-medium text-text-muted">{r.kind === 'CREDIT' ? tx('Credit note') : <>{tx('Cancelled by')} <bdi dir="ltr">{r.takenBackBy}</bdi></>}</span>}
                <p className={cn('text-sm font-semibold tabular text-foreground', r.takenBackBy && 'text-text-faint line-through')}>{r.kind === 'CREDIT' && '−'}{money(r.total)} MAD</p>
                <div className="flex gap-1">
                  <Button variant="ghost" className="px-3" aria-label={`PDF ${r.number}`} isLoading={busy === r.id} onClick={() => act(r.id, () => downloadBill(r))}><Download className="h-4 w-4" /></Button>
                  {r.kind === 'INVOICE' && !r.takenBackBy && (
                    <Can right="payment.verify"><Button variant="ghost" className="px-3" aria-label={`${tx('Cancel the invoice')} ${r.number}`} title={tx('Cancel the invoice')} onClick={() => setCancelling(r)}><Undo2 className="h-4 w-4" /></Button></Can>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="text-sm text-text-muted">{tx('An invoice is never deleted. A mistake gets a credit note, so your accountant sees every number.')} <Link href="/dashboard/settings#papers" className="font-semibold text-primary">{tx('Your ICE, VAT and first number')}</Link></p>

      <Modal isOpen={!!cancelling} onClose={() => setCancelling(null)} title={tx('Cancel this invoice?')} description={cancelling ? fill(tx('CarHub makes a credit note for {number}. Then you can make a new invoice in the booking.'), { number: cancelling.number }) : undefined} size="sm">
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={() => setCancelling(null)}>{tx('No, go back')}</Button>
          <Button variant="danger" isLoading={busy === 'cancel'} onClick={() => cancelling && act('cancel', async () => { await api.post(`/bills/${cancelling.id}/cancel`); setCancelling(null); showToast('success', tx('The invoice is cancelled'), cancelling.number); await load(); })}>{tx('Yes, cancel it')}</Button>
        </div>
      </Modal>
    </div>
  );
}
