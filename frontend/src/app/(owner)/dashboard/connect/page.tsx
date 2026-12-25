"use client";

import { useCallback, useEffect, useState } from 'react';
import { useFormatter } from '@/i18n/format';
import { CheckCircle2, Copy, Eye, Plug, Send, Trash2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';

type Link = { id: string; url: string; event: string; secret: string | null; lastAt: string | null; lastAnswer: number | null };
const EVENTS = [
  ['ALL', 'Everything about bookings'],
  ['BOOKING_CREATED', 'Only new bookings'],
  ['BOOKING_STATUS_UPDATED', 'Only when a booking changes'],
] as const;
const field = 'mt-1.5 h-12 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** For agencies that use other programs: CarHub tells them about every booking. */
export default function ConnectPage() {
  const tx = useTx();
  const format = useFormatter();
  const { showToast } = useToast();
  const [links, setLinks] = useState<Link[] | null>(null);
  const [url, setUrl] = useState('');
  const [event, setEvent] = useState<string>('ALL');
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => api.get<Link[]>('/webhooks').then((r) => setLinks(r.data), () => setLinks([])), []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (key: string, work: () => Promise<void>, wrong = 'Check your internet and try again.') => {
    setBusy(key);
    try {
      await work();
      await load();
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      // 403 opens the window about the plan by itself.
      if (status !== 403) showToast('danger', tx('It did not work'), tx(status === 400 ? wrong : 'Check your internet and try again.'));
    } finally {
      setBusy(null);
    }
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    void run('add', async () => {
      await api.post('/webhooks/subscribe', { url: url.trim(), event });
      setUrl('');
      showToast('success', tx('Connected'), tx('Press “Send a test” to try it.'));
    }, 'The address must start with https:// and be open on the internet.');
  };
  const test = (l: Link) =>
    run(l.id, async () => {
      const { data } = await api.post<{ ok: boolean; answer: number }>(`/webhooks/${l.id}/test`);
      showToast(data.ok ? 'success' : 'danger', tx(data.ok ? 'The test arrived' : 'The test did not arrive'), data.answer ? `${tx('Answer')}: ${data.answer}` : tx('Nobody answered at this address.'));
    });
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => showToast('success', tx('Copied'), ''), () => undefined);

  return (
    <div className="max-w-3xl space-y-6 pb-20">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('Connect your own tools')}</h1>
        <p className="mt-1.5 text-sm text-text-muted">{tx('You use another program, for example for accounting, or Zapier, Make or Google Sheets? CarHub can tell it about every booking.')}</p>
      </header>

      <Card>
        <form onSubmit={add} className="space-y-4">
          <label className="block text-sm font-medium text-foreground">
            {tx('The address your program gave you (webhook)')}
            <input type="url" required pattern="https://.+" maxLength={2000} dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.zapier.com/…" className={field} />
          </label>
          <label className="block text-sm font-medium text-foreground">
            {tx('What should CarHub send?')}
            <select value={event} onChange={(e) => setEvent(e.target.value)} className={field}>{EVENTS.map(([id, label]) => <option key={id} value={id}>{tx(label)}</option>)}</select>
          </label>
          <Button type="submit" isLoading={busy === 'add'}><Plug className="h-4 w-4" />{tx('Connect')}</Button>
        </form>
      </Card>

      {!links ? (
        <Skeleton className="h-24 rounded-2xl" />
      ) : links.length === 0 ? (
        <p className="text-sm text-text-muted">{tx('Nothing is connected yet. Most agencies do not need this page.')}</p>
      ) : (
        <ul className="divide-y divide-hairline rounded-2xl border border-hairline bg-surface">
          {links.map((l) => {
            const good = l.lastAnswer !== null && l.lastAnswer >= 200 && l.lastAnswer < 300;
            return (
              <li key={l.id} className="space-y-3 p-5">
                <div>
                  <p dir="ltr" className="truncate text-sm font-semibold text-foreground rtl:text-right">{l.url.replace(/^https:\/\//, '')}</p>
                  <p className="mt-0.5 text-sm text-text-muted">{tx(EVENTS.find(([id]) => id === l.event)?.[1] ?? 'Everything about bookings')}</p>
                  {l.lastAt && (
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-foreground">
                      {good ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : <XCircle className="h-4 w-4 shrink-0 text-danger" />}
                      {tx(good ? 'The last message arrived' : 'The last message did not arrive')}, {format.dateTime(new Date(l.lastAt), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Casablanca' })}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" isLoading={busy === l.id} onClick={() => test(l)}><Send className="h-4 w-4" />{tx('Send a test')}</Button>
                  <Button variant="ghost" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}><Eye className="h-4 w-4" />{tx('Secret')}</Button>
                  <Button variant="ghost" isLoading={busy === `x${l.id}`} onClick={() => run(`x${l.id}`, async () => { await api.delete(`/webhooks/${l.id}`); showToast('success', tx('Disconnected'), ''); })}><Trash2 className="h-4 w-4" />{tx('Disconnect')}</Button>
                </div>
                {open === l.id && l.secret && (
                  <div className="rounded-xl bg-surface-raised p-4">
                    <p className="text-sm text-text-muted">{tx('With this secret your program checks that a message really comes from CarHub (header X-CarHub-Signature, HMAC-SHA256 of the message).')}</p>
                    <button type="button" onClick={() => copy(l.secret ?? '')} className="mt-2 flex min-h-11 items-center gap-2 text-start font-mono text-sm text-foreground [overflow-wrap:anywhere]"><Copy className="h-4 w-4 shrink-0 text-primary" /><bdi dir="ltr">{l.secret}</bdi></button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
