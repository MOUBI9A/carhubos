"use client";

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, Download, HardDriveDownload, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';

interface Problem {
  id: string;
  source: string;
  place: string;
  message: string;
  details: string | null;
  count: number;
  firstAt: string;
  lastAt: string;
  solvedAt: string | null;
}
interface Copy {
  name: string;
  at: string;
  bytes: number;
}

const SOURCE: Record<string, string> = { SERVER: 'Server', SCREEN: 'Page', BACKUP: 'Copy of the data' };
const DAY_MS = 86_400_000;
const size = (bytes: number) => (bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

/** For the person who runs CarHub: is there a copy of the data, and did something break? */
export default function SafetyPage() {
  const tx = useTx();
  const dates = useDates();
  const { showToast } = useToast();
  const [data, setData] = useState<{ problems: Problem[]; backups: Copy[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [allCopies, setAllCopies] = useState(false);

  const load = useCallback(async () => {
    try {
      setData((await api.get('/saas-admin/safety')).data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (key: string, what: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await what();
      if (done) showToast('success', tx(done), '');
    } catch {
      showToast('danger', tx('It did not work'), tx('Try again in one minute.'));
    } finally {
      setBusy(null);
    }
  };
  const copyNow = () => act('now', async () => { await api.post('/saas-admin/safety/backups', undefined, { timeout: 120_000 }); await load(); }, 'The copy is ready');
  const download = (name: string) => act(name, async () => { window.location.href = (await api.get(`/saas-admin/safety/backups/${name}/link`)).data.url; });
  const solved = (id: string) => act(id, async () => { await api.post(`/saas-admin/safety/problems/${id}/solved`); await load(); });

  if (failed)
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{tx('Safety')}</h1>
        <p className="text-base text-text-muted">{tx('Connection problem. Check your internet and try again.')}</p>
        <Button onClick={load}>{tx('Try again')}</Button>
      </div>
    );

  const openProblems = data?.problems.filter((p) => !p.solvedAt) ?? [];
  const last = data?.backups[0];
  // The night copy runs every 24 hours; two hours of delay are normal.
  // eslint-disable-next-line react-hooks/purity
  const fresh = !!last && Date.now() - new Date(last.at).getTime() < DAY_MS + 2 * 3_600_000;
  const shown = data ? (all ? data.problems : openProblems) : [];

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">{tx('Safety')}</h1>
          <p className="mt-1 text-base text-text-muted">{tx('The copy of the data every night, and what broke.')}</p>
        </div>
        <Button variant="outline" onClick={load}><RefreshCw className="h-4 w-4" />{tx('Refresh')}</Button>
      </header>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl font-semibold text-foreground">{tx('Copies of the data')}</h2>
          <Button onClick={copyNow} isLoading={busy === 'now'}><HardDriveDownload className="h-4 w-4" />{tx('Make a copy now')}</Button>
        </div>
        {!data ? (
          <Skeleton className="mt-5 h-40 w-full rounded-2xl" />
        ) : (
          <>
            <p className={cn('mt-3 flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm', fresh ? 'bg-success/10 text-foreground' : 'bg-warning/10 text-foreground')}>
              <ShieldCheck className={cn('mt-0.5 h-4 w-4 shrink-0', fresh ? 'text-success' : 'text-warning')} />
              {last ? <span>{tx('Last copy:')} {dates.long(last.at)}, {size(last.bytes)}. {!fresh && tx('It is old. Make one now.')}</span> : <span>{tx('There is no copy yet. Make the first one now.')}</span>}
            </p>
            {data.backups.length > 0 && (
              <ul className="mt-4 divide-y divide-hairline rounded-2xl border border-hairline">
                {(allCopies ? data.backups : data.backups.slice(0, 3)).map((b) => (
                  <li key={b.name} className="flex items-center justify-between gap-4 px-5 py-3">
                    <span className="text-sm text-foreground">{dates.long(b.name.slice(7, 17))}<span className="ms-3 text-text-muted">{size(b.bytes)}</span></span>
                    <Button variant="ghost" size="sm" onClick={() => download(b.name)} isLoading={busy === b.name}><Download className="h-4 w-4" />{tx('Download')}</Button>
                  </li>
                ))}
              </ul>
            )}
            {data.backups.length > 3 && !allCopies && (
              <button type="button" onClick={() => setAllCopies(true)} className="mt-3 text-sm font-medium text-primary hover:underline">{tx('Show all copies')} ({data.backups.length})</button>
            )}
            <p className="mt-3 max-w-3xl text-sm text-text-muted">{tx('CarHub keeps the last 14 copies, in the same Supabase account as the data. Once a week, download one to your computer: if you lose the account, you still have it. It holds private data of clients: keep it for you. Photos and scanned papers are not in the copy.')}</p>
          </>
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl font-semibold text-foreground">{tx('Problems')} {openProblems.length > 0 && <span className="text-text-muted">({openProblems.length})</span>}</h2>
          {!!data && data.problems.length > openProblems.length && (
            <button type="button" onClick={() => setAll(!all)} className="text-sm font-medium text-primary hover:underline">{tx(all ? 'Hide the solved ones' : 'Show the solved ones too')}</button>
          )}
        </div>
        <p className="mt-1 text-sm text-text-muted">{tx('When the server has a new problem, CarHub writes to support@carhub.codes at once.')}</p>
        {!data ? (
          <Skeleton className="mt-5 h-40 w-full rounded-2xl" />
        ) : shown.length === 0 ? (
          <p className="mt-5 flex items-center gap-2.5 rounded-2xl border border-hairline px-5 py-8 text-base text-foreground"><Check className="h-5 w-5 text-success" />{tx('Nothing is broken.')}</p>
        ) : (
          <ul className="mt-5 divide-y divide-hairline rounded-2xl border border-hairline">
            {shown.map((p) => (
              <li key={p.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id} className="min-w-0 flex-1 text-start">
                    <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <span dir="ltr" className="truncate">{p.place}</span>
                      <ChevronDown className={cn('h-4 w-4 shrink-0 text-text-faint transition-transform', open === p.id && 'rotate-180')} />
                    </span>
                    <span dir="ltr" className="mt-1 block text-start text-sm text-text-muted [overflow-wrap:anywhere]">{p.message}</span>
                    <span className="mt-1 block text-xs text-text-faint">{tx(SOURCE[p.source] ?? p.source)}, {p.count} {tx(p.count === 1 ? 'time' : 'times')}, {tx('last:')} {dates.long(p.lastAt)}</span>
                  </button>
                  {p.solvedAt ? <span className="text-sm text-success">{tx('Solved')}</span> : <Button variant="outline" size="sm" onClick={() => solved(p.id)} isLoading={busy === p.id}>{tx('Solved')}</Button>}
                </div>
                {open === p.id && p.details && <pre dir="ltr" className="mt-3 overflow-x-auto rounded-xl bg-surface-raised p-4 text-xs text-text-muted">{p.details}</pre>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
