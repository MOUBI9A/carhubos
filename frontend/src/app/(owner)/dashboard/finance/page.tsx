"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFormatter } from 'next-intl';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, CreditCard, Plus, Search, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Avatar } from '@/components/ui/Avatar';
import { Combobox } from '@/components/ui/Combobox';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/lib/contexts/ToastContext';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import api from '@/lib/api';
import { CATEGORY_LABEL, EXPENSE_CATEGORIES } from './categories';
import { Can } from '@/components/Can';
import { extraTitle } from '@/lib/extras';

type Party = {
  customer?: { firstName?: string; lastName?: string } | null;
  car?: { brand?: string; model?: string } | null;
} | null;
type Expense = { id: string; category: string; description: string; amount: number; date: string };
type Payment = {
  id: string; amount: number; method: string; type?: string; date?: string;
  /** `label` = the kind of cost when the bill is not for the rental itself. */
  invoice?: { booking?: Party; label?: string | null } | null;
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

type Tab = 'check' | 'all' | 'in' | 'out';

interface Row {
  key: string; id: string; date: string; title: string; detail: string; amount: number; isIn: boolean; isCost: boolean;
}

export default function PaymentsAndCostsPage() {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const { showToast } = useToast();

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [pending, setPending] = useState<Payment[]>([]);
  const [recent, setRecent] = useState<Payment[]>([]);
  const [openInvoices, setOpenInvoices] = useState<OpenInvoice[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(25);
  const [form, setForm] = useState<'cost' | 'payment' | null>(null);
  const [removing, setRemoving] = useState<Row | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');

  const load = useCallback(async () => {
    try {
      const [e, p, r] = await Promise.all([
        api.get<Expense[]>('/expenses'),
        api.get<Payment[]>('/payments/pending'),
        api.get<Payment[]>('/payments/recent'),
      ]);
      setExpenses(e.data);
      setPending(p.data);
      setRecent(r.data);
    } catch {
      showToast('danger', tx('Connection problem'), tx('Please try again.'));
    } finally {
      setIsLoading(false);
    }
  }, [showToast, tx]);

  useEffect(() => {
    void load();
  }, [load]);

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

  const rows = useMemo<Row[]>(() => {
    const words = query.trim().toLowerCase();
    const list: Row[] = [
      ...recent.map((p) => ({
        key: `p-${p.id}`,
        id: p.id,
        date: p.date ?? '',
        title: who(p.invoice?.booking) || tx('Payment'),
        detail: [carOf(p.invoice?.booking), p.invoice?.label && extraTitle({ kind: p.invoice.label }, tx), tx(METHOD_WORD[p.method] ?? p.method)].filter(Boolean).join(', '),
        amount: Number(p.amount),
        isIn: p.type !== 'REFUND',
        isCost: false,
      })),
      ...expenses.map((e) => ({
        key: `e-${e.id}`,
        id: e.id,
        date: e.date ?? '',
        title: e.description || tx(CATEGORY_LABEL[e.category] ?? 'Other'),
        detail: tx(CATEGORY_LABEL[e.category] ?? 'Other'),
        amount: Number(e.amount),
        isIn: false,
        isCost: true,
      })),
    ];
    return list
      .filter((r) => (tab === 'in' ? r.isIn : tab === 'out' ? !r.isIn : true))
      .filter((r) => !words || `${r.title} ${r.detail}`.toLowerCase().includes(words))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [recent, expenses, tab, query, tx]);

  const pendingTotal = pending.reduce((n, p) => n + Number(p.amount), 0);
  const money = (n: number) => format.number(n, { maximumFractionDigits: 2 });
  const invoice = openInvoices?.find((i) => i.id === invoiceId);

  const groups = useMemo(() => {
    const map = new Map<string, Row[]>();
    rows.slice(0, visible).forEach((r) => {
      const key = r.date.slice(0, 7);
      map.set(key, [...(map.get(key) ?? []), r]);
    });
    return [...map.entries()];
  }, [rows, visible]);

  const addCost = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const value = Number(data.get('amount'));
    const category = String(data.get('category'));
    void save(
      'cost',
      () => api.post('/expenses', { category, description: String(data.get('desc') || '').trim() || tx(CATEGORY_LABEL[category] ?? 'Other'), amount: value }),
      [tx('Cost added'), `${money(value)} MAD`],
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
      [tx(type === 'REFUND' ? 'Refund saved' : 'Payment saved'), `${money(value)} MAD`],
      tx('The payment was not saved'),
    );
  };

  const TABS: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'all', label: 'All' },
    { id: 'in', label: 'Money in' },
    { id: 'out', label: 'Costs' },
    { id: 'check', label: 'To check', count: pending.length },
  ];

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('Payments and costs')}</h1>
          <p className="mt-1 text-sm text-text-muted">{tx('Every payment you received and every cost you paid')}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Can right="expense.manage"><Button variant="outline" onClick={() => setForm('cost')}>
            <Plus className="h-4 w-4" />
            {tx('Add cost')}
          </Button></Can>
          <Can right="payment.record"><Button onClick={() => setForm('payment')}>
            <CreditCard className="h-4 w-4" />
            {tx('Add payment')}
          </Button></Can>
        </div>
      </header>

      {pending.length > 0 && tab !== 'check' && (
        <button type="button" onClick={() => setTab('check')} className="flex w-full items-center gap-4 rounded-2xl bg-warning/10 p-4 text-start transition-colors hover:bg-warning/15">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning/15 text-lg font-semibold text-warning">{pending.length}</span>
          <span className="flex-1 text-sm text-foreground">
            <strong className="font-semibold">{tx('Payments to check')}: {money(pendingTotal)} MAD.</strong>{' '}
            {tx('Confirm each one when you really have the money.')}
          </span>
          <span className="hidden text-sm font-semibold text-primary sm:block">{tx('Check now')}</span>
        </button>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label={tx('View')} className="flex max-w-full overflow-x-auto rounded-xl border border-hairline bg-surface p-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => { setTab(item.id); setVisible(25); }}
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
        {tab !== 'check' && (
          <label className="relative w-full sm:ms-auto sm:w-64">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx('Search')} aria-label={tx('Search')} className="h-12 w-full rounded-xl border border-hairline bg-surface pe-3 ps-10 text-sm outline-none placeholder:text-text-faint focus:border-primary" />
          </label>
        )}
      </div>

      {isLoading ? (
        <Card padding="none" className="space-y-3 p-4">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
        </Card>
      ) : tab === 'check' ? (
        <Card padding="none" className="overflow-hidden">
          {pending.length === 0 ? (
            <div className="py-14 text-center">
              <CheckCircle2 className="mx-auto h-9 w-9 text-success" />
              <p className="mt-3 text-base font-semibold text-foreground">{tx('Nothing to check')}</p>
              <p className="mt-1 text-sm text-text-muted">{tx('New bookings appear here until you confirm the money.')}</p>
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {pending.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
                  <Avatar name={who(p.invoice?.booking)} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{who(p.invoice?.booking) || '—'}</p>
                    <p className="truncate text-sm text-text-muted">{carOf(p.invoice?.booking)}{p.invoice?.label && `, ${extraTitle({ kind: p.invoice.label }, tx)}`}</p>
                  </div>
                  <p className="text-base font-semibold tabular text-foreground">{money(Number(p.amount))} MAD</p>
                  <Can right="payment.verify"><Button
                    className="w-full sm:w-auto"
                    isLoading={busy === p.id}
                    onClick={() => save(p.id, () => api.patch(`/payments/${p.id}/verify`), [tx('Payment confirmed'), `${money(Number(p.amount))} MAD`], tx('The payment was not saved'))}
                  >
                    {tx('I received this money')}
                  </Button></Can>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : rows.length === 0 ? (
        <Card className="py-14 text-center text-sm text-text-muted">{query ? tx('Nothing found') : tx('No payments or costs yet.')}</Card>
      ) : (
        <div className="space-y-6">
          {groups.map(([month, list]) => (
            <section key={month}>
              <h2 className="mb-2 text-sm font-semibold text-text-muted first-letter:uppercase">{month ? dates.month(`${month}-15`) : tx('Other')}</h2>
              <Card padding="none" className="overflow-hidden">
                <ul className="divide-y divide-hairline">
                  {list.map((r) => (
                    <li key={r.key} className="group flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
                      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', r.isIn ? 'bg-success/10 text-success' : 'bg-surface-raised text-text-muted')}>
                        {r.isIn ? <ArrowDownLeft className="h-5 w-5" /> : <ArrowUpRight className="h-5 w-5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{r.title}</p>
                        {r.detail !== r.title && <p className="truncate text-sm text-text-muted">{r.detail}</p>}
                      </div>
                      <div className="shrink-0 text-end">
                        <p className={cn('text-sm font-semibold tabular', r.isIn ? 'text-success' : 'text-foreground')}>
                          {r.isIn ? '+' : '−'}{money(r.amount)} MAD
                        </p>
                        <p className="text-xs text-text-faint">{r.date && dates.medium(r.date)}</p>
                      </div>
                      {r.isCost && (
                        <Can right="expense.manage"><button type="button" onClick={() => setRemoving(r)} aria-label={`${tx('Remove')}: ${r.title}`} className="-me-2 rounded-lg p-2.5 text-text-faint transition-colors hover:bg-danger/10 hover:text-danger">
                          <Trash2 className="h-4 w-4" />
                        </button></Can>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ))}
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
                options={openInvoices.map((i) => ({ id: i.id, label: `${who(i.booking) || '—'}, ${carOf(i.booking)}${i.label ? `, ${extraTitle({ kind: i.label }, tx)}` : ''}`, sublabel: `${money(Number(i.left))} MAD ${tx('to pay')}` }))}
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
            {invoice && <span className="mt-1 block text-xs">{tx('Total price')}: {money(Number(invoice.amount))} MAD, {tx('still to pay')}: {money(Number(invoice.left))} MAD</span>}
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

      <Modal isOpen={!!removing} onClose={() => setRemoving(null)} title={tx('Remove this cost?')} description={removing ? `${removing.title}, ${money(removing.amount)} MAD` : undefined} size="sm">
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
