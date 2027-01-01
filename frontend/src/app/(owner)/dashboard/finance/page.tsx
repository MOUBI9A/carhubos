"use client";

import { listed } from '@/i18n/count';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, CreditCard, FileSpreadsheet, MessageCircle, Plus, Search, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Avatar } from '@/components/ui/Avatar';
import { Combobox } from '@/components/ui/Combobox';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/lib/contexts/ToastContext';
import { useAuth } from '@/lib/contexts/AuthContext';
import { downloadExcel } from '@/lib/excel';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import api from '@/lib/api';
import { CATEGORY_LABEL, EXPENSE_CATEGORIES } from './categories';
import { Can } from '@/components/Can';
import { MonthSwitch, today } from '@/components/MonthSwitch';
import { extraTitle } from '@/lib/extras';
import { fill, whatsappLink } from '@/lib/site';

type Party = {
  customer?: { firstName?: string; lastName?: string } | null;
  car?: { brand?: string; model?: string } | null;
} | null;
type Payment = {
  id: string; amount: number; method: string; type?: string; date?: string;
  /** `label` = the kind of cost when the bill is not for the rental itself. */
  invoice?: { booking?: Party; label?: string | null } | null;
  /** Who took the money. */
  createdBy?: { name: string } | null;
};
/** One line of the book; see payments/ledger.service.ts on the server. */
type LedgerRow = {
  id: string; kind: 'PAYMENT' | 'REFUND' | 'COST' | 'REPAIR'; date: string; amount: number; code: string;
  title: string; label: string | null; car: string; plate: string; reference: string | null;
};
type Ledger = { month: string; first: string; rows: LedgerRow[]; totals: { in: number; refunds: number; costs: number; left: number }; waiting: { count: number; total: number } };
/** Clients who have the car, or gave it back, and did not pay everything. */
type Owing = {
  count: number; total: number;
  items: { id: string; status: string; startDate: string; endDate: string; left: number; customer: { firstName: string; lastName: string; phone: string }; car: { brand: string; model: string; licensePlate: string; imageUrl: string | null } }[];
};
type OpenInvoice = { label?: string | null; id: string; amount: number; left: number; booking?: Party };

const METHOD_WORD: Record<string, string> = {
  CASH: 'Cash', CARD: 'Card', BANK_TRANSFER: 'Bank transfer', TRANSFER: 'Bank transfer',
  CHECK: 'Cheque', CHEQUE: 'Cheque', STRIPE: 'Card online', ONLINE: 'Card online',
};

const who = (b?: Party) => `${b?.customer?.firstName ?? ''} ${b?.customer?.lastName ?? ''}`.trim();
const carOf = (b?: Party) => `${b?.car?.brand ?? ''} ${b?.car?.model ?? ''}`.trim();

const field =
  'mt-1 h-12 w-full rounded-xl border border-border bg-surface px-4 text-sm text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

type Tab = 'all' | 'in' | 'out' | 'owe' | 'check';

const isIn = (r: LedgerRow) => r.kind === 'PAYMENT';

export default function PaymentsAndCostsPage() {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const { showToast } = useToast();

  const { can } = useAuth();
  const locale = useLocale();
  const mayCheck = can('payment.verify');
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [book, setBook] = useState<Ledger | null>(null);
  const [pending, setPending] = useState<Payment[]>([]);
  const [owing, setOwing] = useState<Owing | null>(null);
  const [openInvoices, setOpenInvoices] = useState<OpenInvoice[] | null>(null);
  // "?show=owe": from the first page, straight to the clients who did not pay.
  const show = useSearchParams()?.get('show');
  const [tab, setTab] = useState<Tab>(show === 'owe' ? 'owe' : 'all');
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(50);
  const [form, setForm] = useState<'cost' | 'payment' | null>(null);
  const [removing, setRemoving] = useState<LedgerRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');

  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const [ledger, waiting, open] = await Promise.all([
        api.get<Ledger>('/payments/ledger', { params: { month } }),
        mayCheck ? api.get<Payment[]>('/payments/pending').then((r) => r.data) : [],
        api.get<Owing>('/payments/owing').then((r) => r.data),
      ]);
      // Somebody who presses the arrow twice gets the month of the last press.
      if (mine !== turn.current) return;
      setBook(ledger.data);
      setPending(waiting);
      setOwing(open);
    } catch {
      if (mine === turn.current) showToast('danger', tx('Connection problem'), tx('Please try again.'));
    }
  }, [month, mayCheck, showToast, tx]);

  useEffect(() => {
    void load();
  }, [load]);

  // Coming for the clients who did not pay: on a phone the list is under the numbers of the month.
  const loaded = !!book;
  useEffect(() => {
    if (show === 'owe' && loaded) list.current?.scrollIntoView({ block: 'start' });
  }, [show, loaded]);

  useEffect(() => {
    if (form !== 'payment') return;
    setInvoiceId('');
    setAmount('');
    setOpenInvoices(null);
    api.get<OpenInvoice[]>('/payments/open-invoices').then((r) => setOpenInvoices(r.data)).catch(() => setOpenInvoices([]));
  }, [form]);

  const save = async (key: string, work: () => Promise<unknown>, done: [string, string], failed: string) => {
    setBusy(key);
    try {
      await work();
      showToast('success', done[0], done[1]);
      setForm(null);
      setRemoving(null);
      await load();
    } catch {
      showToast('danger', failed, tx('Check the details and try again.'));
    } finally {
      setBusy(null);
    }
  };

  const kindOf = useCallback((r: LedgerRow) => (r.kind === 'PAYMENT' || r.kind === 'REFUND' ? tx(METHOD_WORD[r.code] ?? r.code) : tx(CATEGORY_LABEL[r.code] ?? 'Other')), [tx]);
  const rows = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (book?.rows ?? []).filter((r) => {
      if (tab === 'in' && !isIn(r)) return false;
      if (tab === 'out' && isIn(r)) return false;
      const text = `${r.title} ${r.car} ${r.plate} ${r.reference ?? ''} ${kindOf(r)} ${r.amount}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [book, tab, query, kindOf]);
  const ready = book?.month === month;

  // The list shows the newest 100; the number on the button counts all of them.
  const waiting = book?.waiting ?? { count: 0, total: 0 };
  const money = (n: number) => format.number(n, { maximumFractionDigits: 2 });
  const invoice = openInvoices?.find((i) => i.id === invoiceId);

  /** What an accountant asks for every month: one line for each amount, in and out in their own columns. */
  const download = () => {
    if (!book) return;
    const KIND = { PAYMENT: 'Payment', REFUND: 'Refund', COST: 'Cost', REPAIR: 'Repair' } as const;
    const lines = [...book.rows].reverse().map((r) => [
      new Date(`${r.date}T12:00:00Z`), tx(KIND[r.kind]), r.title, r.car, r.plate, r.label ? extraTitle({ kind: r.label }, tx) : '', kindOf(r), r.reference ?? '',
      isIn(r) ? r.amount : null, isIn(r) ? null : r.amount,
    ]);
    downloadExcel(`CarHub ${book.month}`, [
      [tx('Day'), tx('What is it?'), tx('Name or note'), tx('Car'), tx('Plate'), tx('For'), tx('How, or what kind'), tx('Receipt number'), `${tx('Money in')} (${tx('MAD')})`, `${tx('Money out')} (${tx('MAD')})`],
      ...lines,
      [tx('Total'), '', '', '', '', '', '', '', book.totals.in, Math.round((book.totals.refunds + book.totals.costs) * 100) / 100],
      [tx('What stays'), '', '', '', '', '', '', '', book.totals.left, null],
    ], { sheet: dates.month(`${book.month}-15`), totals: 2, rtl: locale === 'ar' });
    showToast('success', tx('The file is ready'), tx('Open the file in Excel or Google Sheets.'));
  };

  const addCost = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const value = Number(data.get('amount'));
    const category = String(data.get('category'));
    void save(
      'cost',
      () => api.post('/expenses', { category, date: String(data.get('date') || today()), description: String(data.get('desc') || '').trim() || tx(CATEGORY_LABEL[category] ?? 'Other'), amount: value }),
      [tx('Cost added'), `${money(value)} ${tx('MAD')}`],
      tx('The cost was not added'),
    );
  };

  const addPayment = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const type = String(data.get('type'));
    if (!invoiceId) {
      showToast('danger', tx('Something is missing'), tx('Choose which rental this money is for.'));
      return;
    }
    const value = Number(amount);
    void save(
      'payment',
      () =>
        api.post('/payments', {
          invoiceId,
          amount: value,
          type,
          method: String(data.get('method')),
          reference: String(data.get('reference') || '').trim() || undefined,
          autoVerify: true,
        }),
      [tx(type === 'REFUND' ? 'Refund saved' : 'Payment saved'), `${money(value)} ${tx('MAD')}`],
      tx('The payment was not saved'),
    );
  };

  const TABS: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'all', label: 'All' },
    { id: 'in', label: 'Money in' },
    { id: 'out', label: 'Money out' },
    { id: 'owe', label: 'Not paid', count: owing?.count },
    ...(mayCheck ? [{ id: 'check' as const, label: 'To check', count: waiting.count }] : []),
  ];

  return (
    <div className="space-y-6 pb-10">
      <PageHead title={tx('Payments and costs')} text={tx('Everything that came in and went out, month by month')}>
        <Can right="expense.manage"><Button variant="outline" onClick={() => setForm('cost')}>
            <Plus className="h-4 w-4" />
            {tx('Add cost')}
          </Button></Can>
          <Can right="payment.record"><Button onClick={() => setForm('payment')}>
            <CreditCard className="h-4 w-4" />
            {tx('Add payment')}
          </Button></Can>
      </PageHead>

      <section className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline p-3 sm:px-5">
          <MonthSwitch month={month} first={book?.first} onChange={(m) => { setMonth(m); setVisible(50); }} />
          <Button variant="outline" onClick={download} disabled={!ready || !book?.rows.length}><FileSpreadsheet className="h-4 w-4" />{tx('Excel for the accountant')}</Button>
        </div>
        <dl className={cn('grid grid-cols-3 divide-x divide-hairline transition-opacity', !ready && 'opacity-40')}>
          {([['Money in', book?.totals.in, 'text-success'], ['Money out', (book?.totals.costs ?? 0) + (book?.totals.refunds ?? 0), 'text-foreground'], ['What stays', book?.totals.left, (book?.totals.left ?? 0) < 0 ? 'text-danger' : 'text-foreground']] as const).map(([label, value, tone]) => (
            <div key={label} className="min-w-0 px-3 py-4 sm:px-5">
              <dt className="text-sm text-text-muted">{tx(label)}</dt>
              <dd className={cn('mt-1 text-base font-semibold tabular sm:text-2xl', tone)}>{book ? format.number(value ?? 0, { maximumFractionDigits: 0 }) : '…'} <span className="block text-xs font-normal text-text-muted sm:inline sm:text-sm">{tx('MAD')}</span></dd>
            </div>
          ))}
        </dl>
      </section>

      {mayCheck && waiting.count > 0 && tab !== 'check' && (
        <button type="button" onClick={() => setTab('check')} className="flex w-full items-center gap-4 rounded-2xl bg-warning/10 p-4 text-start transition-colors hover:bg-warning/15">
          <span className="flex h-10 min-w-10 shrink-0 items-center justify-center rounded-xl bg-warning/15 px-2 text-lg font-semibold text-warning">{format.number(waiting.count)}</span>
          <span className="flex-1 text-sm text-foreground">
            <strong className="font-semibold">{fill(tx('{n} MAD to check.'), { n: money(waiting.total) })}</strong>{' '}
            {tx('Confirm each one when you really have the money.')}
          </span>
          <span className="hidden text-sm font-semibold text-primary sm:block">{tx('Check now')}</span>
        </button>
      )}

      <div ref={list} className="flex scroll-mt-24 flex-wrap items-center gap-3">
        <div role="group" aria-label={tx('View')} className="flex max-w-full overflow-x-auto rounded-xl border border-hairline bg-surface p-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => { setTab(item.id); setVisible(50); }}
              className={cn(
                'flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors sm:px-4',
                tab === item.id ? 'bg-primary text-primary-foreground' : 'text-text-muted hover:text-foreground',
              )}
            >
              {tx(item.label)}
              {!!item.count && <span className={cn('rounded-md px-1.5 text-xs', tab === item.id ? 'bg-white/20' : 'bg-warning/15 text-warning')}>{item.count}</span>}
            </button>
          ))}
        </div>
        {tab !== 'check' && tab !== 'owe' && (
          <label className="relative w-full sm:ms-auto sm:w-64">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx('Search')} aria-label={tx('Search')} className="h-12 w-full rounded-xl border border-hairline bg-surface pe-3 ps-10 text-sm outline-none placeholder:text-text-faint focus:border-primary" />
          </label>
        )}
      </div>

      {!book ? (
        <Card padding="none" className="space-y-3 p-4">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
        </Card>
      ) : tab === 'owe' ? (
        <Card padding="none" className="overflow-hidden">
          {!owing ? null : owing.count === 0 ? (
            <div className="px-6 py-14 text-center">
              <CheckCircle2 className="mx-auto h-9 w-9 text-success" />
              <p className="mt-3 text-lg font-semibold text-foreground">{tx('Everybody paid')}</p>
              <p className="mt-1 text-sm text-text-muted">{tx('A client who still has to pay appears here when the rental starts.')}</p>
            </div>
          ) : (
            <>
              <p className="border-b border-hairline px-4 py-4 text-sm text-text-muted sm:px-5">
                {tx('Clients still have to pay you')} <strong className="text-base font-semibold tabular text-foreground">{money(owing.total)} {tx('MAD')}</strong>
              </p>
              <ul className="divide-y divide-hairline">
                {owing.items.map((o) => {
                  const name = `${o.customer.firstName} ${o.customer.lastName}`.trim();
                  const wa = whatsappLink(o.customer.phone, fill(tx('Hello {name}, {amount} MAD is still to pay for the {car}. Thank you.'), { name: o.customer.firstName, amount: money(o.left), car: `${o.car.brand} ${o.car.model}` }));
                  return (
                    <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
                      <Avatar name={name} size={40} />
                      <div className="min-w-0 flex-1">
                        <p dir="auto" className="truncate font-semibold text-foreground">{name}</p>
                        <p className="text-sm text-text-muted">{o.car.brand} {o.car.model}, {o.status === 'COMPLETED' ? fill(tx('came back {day}'), { day: dates.short(o.endDate) }) : tx('has the car now')}</p>
                      </div>
                      <p className="text-base font-semibold tabular text-foreground">{money(o.left)} {tx('MAD')}</p>
                      <div className="flex w-full gap-2 sm:w-auto">
                        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`${tx('Remind on WhatsApp')}: ${name}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-foreground/5"><MessageCircle className="h-4 w-4" />{tx('Remind')}</a>}
                        <Link href={`/dashboard/bookings?booking=${o.id}`} className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-xl bg-action px-4 text-sm font-semibold text-action-foreground hover:bg-action-hover">{tx('The client pays')}</Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>
      ) : tab === 'check' ? (
        <Card padding="none" className="overflow-hidden">
          {pending.length === 0 ? (
            <div className="py-14 text-center">
              <CheckCircle2 className="mx-auto h-9 w-9 text-success" />
              <p className="mt-3 text-base font-semibold text-foreground">{tx('Nothing to check')}</p>
              <p className="mt-1 text-sm text-text-muted">{tx('When an agent takes money from a client, you check it here.')}</p>
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {pending.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
                  <Avatar name={who(p.invoice?.booking)} size={40} />
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="truncate text-sm font-semibold text-foreground">{who(p.invoice?.booking) || '—'}</p>
                    <p dir="auto" className="truncate text-sm text-text-muted">{carOf(p.invoice?.booking)}{p.invoice?.label && `, ${extraTitle({ kind: p.invoice.label }, tx)}`}</p>
                    {p.createdBy && <p dir="auto" className="truncate text-sm text-text-muted">{fill(tx('Received by {name}'), { name: p.createdBy.name })}</p>}
                  </div>
                  <p className="text-base font-semibold tabular text-foreground">{money(Number(p.amount))} {tx('MAD')}</p>
                  <Can right="payment.verify"><Button
                    className="w-full sm:w-auto"
                    isLoading={busy === p.id}
                    onClick={() => save(p.id, () => api.patch(`/payments/${p.id}/verify`), [tx('Payment confirmed'), `${money(Number(p.amount))} ${tx('MAD')}`], tx('The payment was not saved'))}
                  >
                    {tx('I received this money')}
                  </Button></Can>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : rows.length === 0 ? (
        <Card className="py-14 text-center text-sm text-text-muted">{tx(!ready ? 'One moment…' : query ? 'Nothing found' : 'Nothing in this month.')}</Card>
      ) : (
        <div className="space-y-6">
          <Card padding="none" className={cn('overflow-hidden transition-opacity', !ready && 'opacity-40')}>
            <ul className="divide-y divide-hairline">
              {rows.slice(0, visible).map((r) => {
                const detail = listed([r.car, r.label && extraTitle({ kind: r.label }, tx), kindOf(r)].filter((w): w is string => !!w));
                const title = r.title || tx(r.kind === 'COST' ? 'Other' : 'Payment');
                return (
                  <li key={`${r.kind}-${r.id}`} className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
                    <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', isIn(r) ? 'bg-success/10 text-success' : 'bg-surface-raised text-text-muted')}>
                      {isIn(r) ? <ArrowDownLeft className="h-5 w-5" /> : <ArrowUpRight className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p dir="auto" className="truncate text-sm font-semibold text-foreground">{title}{r.kind === 'REFUND' && <span className="ms-2 font-normal text-text-muted">({tx('Refund')})</span>}</p>
                      {detail !== title && <p dir="auto" className="truncate text-sm text-text-muted">{detail}</p>}
                    </div>
                    <div className="shrink-0 text-end">
                      <p className={cn('text-sm font-semibold tabular', isIn(r) ? 'text-success' : 'text-foreground')}>{isIn(r) ? '+' : '−'}{money(r.amount)} {tx('MAD')}</p>
                      <p className="text-xs text-text-faint">{dates.medium(r.date)}</p>
                    </div>
                    {r.kind === 'COST' && (
                      <Can right="expense.manage"><button type="button" onClick={() => setRemoving(r)} aria-label={`${tx('Remove')}: ${title}`} className="-me-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2.5 text-text-faint transition-colors hover:bg-danger/10 hover:text-danger">
                        <Trash2 className="h-4 w-4" />
                      </button></Can>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
          {rows.length > visible && (
            <div className="text-center">
              <Button variant="outline" onClick={() => setVisible((n) => n + 50)}>{tx('Show more')} ({rows.length - visible})</Button>
            </div>
          )}
        </div>
      )}

      <Modal isOpen={form === 'cost'} onClose={() => setForm(null)} title={tx('Add a cost')} description={tx('Something your agency paid for')}>
        <form onSubmit={addCost} className="space-y-5">
          <label className="block text-sm text-text-muted">
            {tx('How much? (MAD)')}
            <input name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" required placeholder="0.00" className={cn(field, 'text-lg font-semibold')} />
          </label>
          <label className="block text-sm text-text-muted">
            {tx('What kind of cost?')}
            <select name="category" className={field}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c.code} value={c.code}>{tx(c.label)}</option>)}
            </select>
          </label>
          <label className="block text-sm text-text-muted">
            {tx('Which day?')}
            <input name="date" type="date" required defaultValue={today()} max={today()} className={field} />
          </label>
          <label className="block text-sm text-text-muted">
            {tx('Note (optional)')}
            <input name="desc" placeholder={tx('For example: new tires for the Clio')} className={field} />
          </label>
          <Button type="submit" size="lg" className="w-full" isLoading={busy === 'cost'}>{tx('Save cost')}</Button>
        </form>
      </Modal>

      <Modal isOpen={form === 'payment'} onClose={() => setForm(null)} title={tx('Add a payment')} description={tx('Money a client gave you, or money you gave back')}>
        <form onSubmit={addPayment} className="space-y-5">
          <div>
            <p className="mb-1 text-sm text-text-muted">{tx('For which rental?')}</p>
            {openInvoices === null ? (
              <Skeleton className="h-12 w-full rounded-xl" />
            ) : openInvoices.length === 0 ? (
              <p className="rounded-xl bg-surface-raised p-4 text-sm text-text-muted">{tx('Every rental is paid. There is nothing to collect.')}</p>
            ) : (
              <Combobox
                options={openInvoices.map((i) => ({ id: i.id, label: `${who(i.booking) || '—'}, ${carOf(i.booking)}${i.label ? `, ${extraTitle({ kind: i.label }, tx)}` : ''}`, sublabel: `${money(Number(i.left))} ${tx('MAD')} ${tx('to pay')}` }))}
                value={invoiceId}
                onChange={(id) => {
                  setInvoiceId(id);
                  setAmount(String(Number(openInvoices.find((i) => i.id === id)?.left ?? '')));
                }}
                placeholder={tx('Choose a client')}
                emptyText={tx('No matching client')}
              />
            )}
          </div>
          <label className="block text-sm text-text-muted">
            {tx('How much? (MAD)')}
            <input value={amount} onChange={(e) => setAmount(e.target.value)} type="number" inputMode="decimal" step="0.01" min="0.01" required placeholder="0.00" className={cn(field, 'text-lg font-semibold')} />
            {invoice && <span className="mt-1 block text-xs">{tx('Total price')}: {money(Number(invoice.amount))} {tx('MAD')}, {tx('still to pay')}: {money(Number(invoice.left))} {tx('MAD')}</span>}
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm text-text-muted">
              {tx('What is it?')}
              <select name="type" className={field}>
                <option value="INCOME">{tx('The client paid me')}</option>
                <option value="REFUND">{tx('I gave money back')}</option>
              </select>
            </label>
            <label className="block text-sm text-text-muted">
              {tx('How is it paid?')}
              <select name="method" className={field}>
                <option value="CASH">{tx('Cash')}</option>
                <option value="CARD">{tx('Card')}</option>
                <option value="TRANSFER">{tx('Transfer')}</option>
                <option value="CHEQUE">{tx('Cheque')}</option>
              </select>
            </label>
          </div>
          <label className="block text-sm text-text-muted">
            {tx('Receipt number (optional)')}
            <input name="reference" className={field} />
          </label>
          <Button type="submit" size="lg" className="w-full" disabled={!openInvoices?.length} isLoading={busy === 'payment'}>{tx('Save payment')}</Button>
        </form>
      </Modal>

      <Modal isOpen={!!removing} onClose={() => setRemoving(null)} title={tx('Remove this cost?')} description={removing ? `${removing.title}, ${money(removing.amount)} ${tx('MAD')}` : undefined} size="sm">
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={() => setRemoving(null)}>{tx('No, go back')}</Button>
          <Button
            variant="danger"
            isLoading={busy === 'remove'}
            onClick={() => removing && save('remove', () => api.delete(`/expenses/${removing.id}`), [tx('Cost removed'), removing.title], tx('The cost was not removed'))}
          >
            {tx('Yes, remove it')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
