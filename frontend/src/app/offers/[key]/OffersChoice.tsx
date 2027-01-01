"use client";

import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { AuthShell } from '@/components/AuthShell';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { fill } from '@/lib/site';

export function OffersChoice({ offersKey }: { offersKey: string }) {
  const tx = useTx();
  const [page, setPage] = useState<{ firstName: string; agency: string; ok: boolean } | 'gone' | 'offline' | null>(null);
  const [said, setSaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  useEffect(() => {
    api.post('/public/offers', { key: offersKey }).then((r) => setPage(r.data), (err) => setPage(err?.response ? 'gone' : 'offline'));
  }, [offersKey]);
  if (!page) return <AuthShell title={tx('One moment…')}><div aria-busy="true" className="h-32 animate-pulse rounded-2xl bg-surface-raised" /></AuthShell>;
  if (page === 'gone') return <AuthShell title={tx('This link does not work any more')} subtitle={tx('Ask the agency to send you a new link.')}>{null}</AuthShell>;
  if (page === 'offline') return <AuthShell title={tx('Connection problem')}><Button size="lg" className="w-full" onClick={() => window.location.reload()}>{tx('Try again')}</Button></AuthShell>;
  const answer = async (ok: boolean) => {
    setBusy(true);
    setProblem(false);
    try {
      await api.post('/public/offers/answer', { key: offersKey, ok });
      setPage({ ...page, ok });
      setSaid(true);
    } catch {
      setProblem(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title={fill(tx('Messages from {agency}'), { agency: page.agency })} subtitle={said ? undefined : tx('Birthday wishes, holidays and offers. Messages about your rentals always come.')}>
      {said && <p role="status" className="mb-6 flex items-start gap-3 rounded-xl bg-success/10 px-4 py-3 font-medium text-foreground"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />{tx(page.ok ? 'Good. You get their wishes and offers.' : 'Done. You get no more wishes and offers from them.')}</p>}
      <Button size="lg" variant={page.ok ? 'primary' : 'outline'} className="w-full" isLoading={busy} onClick={() => answer(!page.ok)}>{tx(page.ok ? 'Stop these messages' : 'I want them again')}</Button>
      {problem && <p role="alert" className="mt-4 rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{tx('It did not work. Try again.')}</p>}
    </AuthShell>
  );
}
