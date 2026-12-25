"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useFormatter } from '@/i18n/format';
import { MessageSquareReply, Star } from 'lucide-react';
import { Can } from '@/components/Can';
import { Stars } from '@/components/Stars';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { fill } from '@/lib/site';
import { useDates } from '@/lib/useDates';

type Review = { id: string; rating: number; comment: string | null; name: string; client: string; car: string; answeredAt: string; reply: string | null; hiddenAt: string | null; bookingId: string };
type Mine = { average: number; count: number; rows: Review[] };

/** What clients say after a rental. The agency can answer; it cannot remove a review. */
export default function ReviewsPage() {
  const tx = useTx();
  const format = useFormatter();
  const dates = useDates();
  const { showToast } = useToast();
  const [mine, setMine] = useState<Mine | null>(null);
  const [writing, setWriting] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Mine>('/reviews').then((r) => setMine(r.data), () => showToast('danger', tx('Connection problem'), tx('Please try again.')));
  }, [showToast, tx]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!writing) return;
    setBusy(true);
    try {
      const { data } = await api.patch<{ reply: string | null }>(`/reviews/${writing.id}`, { reply: writing.text });
      setMine((m) => m && { ...m, rows: m.rows.map((r) => (r.id === writing.id ? { ...r, reply: data.reply } : r)) });
      setWriting(null);
      showToast('success', tx('Saved'), tx('Everybody can read your answer.'));
    } catch {
      showToast('danger', tx('It did not work'), tx('Check your internet and try again.'));
    } finally {
      setBusy(false);
    }
  };

  const seen = mine?.rows.filter((r) => !r.hiddenAt) ?? [];
  return (
    <div className="space-y-6 pb-10">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{tx('Client reviews')}</h1>
        <p className="mt-1 text-text-muted">{tx('What clients say after a rental. Everybody can read it on your website.')}</p>
      </header>

      {!mine ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : !mine.rows.length ? (
        <Card className="p-6 sm:p-10">
          <Star className="h-10 w-10 text-primary" />
          <h2 className="mt-4 text-xl font-semibold text-foreground">{tx('No reviews yet')}</h2>
          <ol className="mt-4 max-w-xl list-decimal space-y-2 ps-5 text-text-muted marker:font-semibold marker:text-foreground">
            <li>{tx('A client brings the car back.')}</li>
            <li>{tx('The next day CarHub sends an email with a link. You can also send it on WhatsApp from the booking.')}</li>
            <li>{tx('The client gives stars, and you see them here and on your website.')}</li>
          </ol>
          <Link href="/dashboard/bookings" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary/90">{tx('Open the bookings')}</Link>
        </Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <Card className="p-6">
            <p className="text-5xl font-bold tabular tracking-tight text-foreground">{format.number(mine.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</p>
            <Stars value={mine.average} size="h-6 w-6" className="mt-3" />
            <p className="mt-2 text-text-muted">{fill(tx(mine.count === 1 ? '1 opinion' : '{n} opinions'), { n: mine.count })}</p>
            <ul className="mt-5 space-y-2" aria-label={tx('Stars')}>
              {[5, 4, 3, 2, 1].map((n) => {
                const part = seen.length ? seen.filter((r) => r.rating === n).length / seen.length : 0;
                return (
                  <li key={n} className="flex items-center gap-3 text-sm">
                    <span className="w-3 tabular text-foreground">{n}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-raised"><span className="block h-full rounded-full bg-[#f5a300]" style={{ width: `${part * 100}%` }} /></span>
                    <span className="w-7 text-end tabular text-text-muted">{seen.filter((r) => r.rating === n).length}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card className="divide-y divide-hairline p-0">
            {mine.rows.map((r) => (
              <article key={r.id} className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div>
                    <Stars value={r.rating} size="h-5 w-5" />
                    <p className="mt-1.5 font-semibold text-foreground"><bdi>{r.client}</bdi></p>
                    <p className="text-sm text-text-muted"><bdi>{r.car}</bdi>, <bdi>{dates.medium(r.answeredAt.slice(0, 10))}</bdi></p>
                  </div>
                  <Link href={`/dashboard/bookings?booking=${r.bookingId}`} className="text-sm font-semibold text-primary hover:underline">{tx('Open the booking')}</Link>
                </div>
                {r.comment && <p dir="auto" className="mt-3 w-fit max-w-prose whitespace-pre-line leading-relaxed text-foreground [overflow-wrap:anywhere]">{r.comment}</p>}
                {r.hiddenAt && <p className="mt-3 text-sm font-medium text-text-muted">{tx('CarHub hid this review. Nobody sees it on your website.')}</p>}
                {writing?.id === r.id ? (
                  <form onSubmit={save} className="mt-4 max-w-prose">
                    <label className="block text-sm font-medium text-foreground">
                      {tx('Your answer')}
                      <textarea dir="auto" autoFocus rows={3} maxLength={600} value={writing.text} onChange={(e) => setWriting({ id: r.id, text: e.target.value })} className="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-3 text-base outline-none focus:border-primary" />
                    </label>
                    <p className="mt-1 text-sm text-text-muted">{tx('Stay polite: everybody can read it.')}</p>
                    <div className="mt-3 flex gap-2">
                      <Button type="button" variant="outline" onClick={() => setWriting(null)}>{tx('Cancel')}</Button>
                      <Button type="submit" isLoading={busy}>{tx('Save')}</Button>
                    </div>
                  </form>
                ) : (
                  <>
                    {r.reply && (
                      <div className="mt-4 max-w-prose rounded-xl bg-surface-raised px-4 py-3">
                        <p className="text-sm font-semibold text-foreground">{tx('Your answer')}</p>
                        <p dir="auto" className="mt-1 w-fit whitespace-pre-line text-text-muted [overflow-wrap:anywhere]">{r.reply}</p>
                      </div>
                    )}
                    {!r.hiddenAt && (
                      <Can right="settings.manage">
                        <Button variant="ghost" className="mt-2 -ms-3" onClick={() => setWriting({ id: r.id, text: r.reply ?? '' })}><MessageSquareReply className="h-4 w-4" /> {tx(r.reply ? 'Change your answer' : 'Answer')}</Button>
                      </Can>
                    )}
                  </>
                )}
              </article>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
}
