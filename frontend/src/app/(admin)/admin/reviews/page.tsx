"use client";

import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Stars } from '@/components/Stars';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useDates } from '@/lib/useDates';
import { useToast } from '@/lib/contexts/ToastContext';

type Row = { id: string; rating: number; comment: string | null; name: string; answeredAt: string; reply: string | null; hiddenAt: string | null; agency: { id: string; name: string } };

/** Every review of the platform. Hiding is for insults and private data, not for bad opinions. */
export default function AdminReviews() {
  const tx = useTx();
  const dates = useDates();
  const { showToast } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    api.get<{ rows: Row[] }>('/saas-admin/reviews').then((r) => setRows(r.data.rows), () => showToast('danger', tx('Connection problem'), tx('Please try again.')));
  }, [showToast, tx]);

  const hide = async (r: Row) => {
    setBusy(r.id);
    try {
      await api.patch(`/saas-admin/reviews/${r.id}`, { hidden: !r.hiddenAt });
      setRows((all) => all?.map((x) => (x.id === r.id ? { ...x, hiddenAt: r.hiddenAt ? null : new Date().toISOString() } : x)) ?? all);
    } catch {
      showToast('danger', tx('It did not work'), tx('Check your internet and try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{tx('Client reviews')}</h1>
        <p className="mt-1 max-w-prose text-text-muted">{tx('Hide a review only for insults, private data or lies. A bad opinion stays.')}</p>
      </header>
      {!rows ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : !rows.length ? (
        <Card className="p-8 text-text-muted">{tx('No reviews yet')}</Card>
      ) : (
        <Card className="divide-y divide-hairline p-0">
          {rows.map((r) => (
            <article key={r.id} className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
              <div className={r.hiddenAt ? 'min-w-0 max-w-prose opacity-60' : 'min-w-0 max-w-prose'}>
                <Stars value={r.rating} size="h-5 w-5" />
                <p className="mt-1.5 text-sm text-text-muted"><span className="font-semibold text-foreground">{r.agency.name}</span>, <bdi>{r.name}</bdi>, <bdi>{dates.medium(r.answeredAt.slice(0, 10))}</bdi></p>
                {r.comment && <p dir="auto" className="mt-2 w-fit whitespace-pre-line text-foreground [overflow-wrap:anywhere]">{r.comment}</p>}
                {r.reply && <p dir="auto" className="mt-2 border-s-2 border-border ps-3 text-sm text-text-muted [overflow-wrap:anywhere]">{r.reply}</p>}
              </div>
              <Button variant="outline" isLoading={busy === r.id} onClick={() => hide(r)}>
                {r.hiddenAt ? <><Eye className="h-4 w-4" /> {tx('Show again')}</> : <><EyeOff className="h-4 w-4" /> {tx('Hide')}</>}
              </Button>
            </article>
          ))}
        </Card>
      )}
    </div>
  );
}
