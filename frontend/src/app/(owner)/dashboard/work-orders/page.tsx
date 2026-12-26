"use client";

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Check, Copy, FileDown, MessageCircle, Pencil, Plus, TriangleAlert, Wrench } from 'lucide-react';
import { Figures, PageHead } from '@/components/PageHead';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { count, fullDay } from '@/lib/numbers';
import { fill } from '@/lib/site';
import { cn } from '@/lib/utils';
import { RepairForm } from './RepairForm';
import { carName, isOpen, nextSteps, stageOf, URGENCY, type Group, type Repair, type Step } from './repair';

const quiet = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-text-muted hover:bg-surface-raised hover:text-foreground';

/** Cars in the workshop: what must be done, what it costs, and one button for the next step. */
export default function RepairsPage() {
  const tx = useTx();
  const { showToast } = useToast();
  const wanted = useSearchParams().get('car') ?? undefined;
  const [repairs, setRepairs] = useState<Repair[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [only, setOnly] = useState<Group | null>(null);
  const [shown, setShown] = useState(20);
  const [form, setForm] = useState<{ repair: Repair | null } | null>(wanted ? { repair: null } : null);
  const [checking, setChecking] = useState<Repair | null>(null);
  const [link, setLink] = useState<{ repair: Repair; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState('');
  const [stopping, setStopping] = useState<Repair | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .get<Repair[]>('/work-orders')
      .then(({ data }) => {
        setRepairs(data);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const run = async (id: string, job: () => Promise<unknown>, done?: [string, string]) => {
    setBusy(id);
    try {
      await job();
      if (done) showToast('success', ...done);
      return true;
    } catch (err) {
      const said = (err as { response?: { status?: number } }).response?.status;
      showToast('danger', 'Not saved', said === 409 ? 'Somebody else just changed this repair. Look at it again.' : 'Check your connection and try again.');
      return false;
    } finally {
      setBusy(null);
      load();
    }
  };
  const move = (r: Repair, to: string, done?: [string, string]) => run(r.id, () => api.patch(`/work-orders/${r.id}/status`, { status: to }), done);

  const press = async (r: Repair, step: Step) => {
    if (!('open' in step)) {
      await move(r, step.to, step.to === 'IN_PROGRESS' && r.fleetCarId ? ['The work goes on', 'Nobody can rent this car until the repair is finished.'] : ['Repair updated', '']);
    } else if (step.open === 'check') {
      setNote('');
      setChecking(r);
    } else {
      await run(r.id, async () => {
        const { data } = await api.get<{ sharePath: string }>(`/work-orders/${r.id}/share-link`);
        if (r.status === 'DRAFT') await api.patch(`/work-orders/${r.id}/status`, { status: 'AWAITING_APPROVAL' });
        setCopied(false);
        setLink({ repair: r, url: `${window.location.origin}${data.sharePath}` });
      });
    }
  };

  const check = async (good: boolean) => {
    if (!checking) return;
    const ok = await run(
      checking.id,
      () => api.post(`/work-orders/${checking.id}/verify`, { dtcCleared: good, ...(note.trim() ? { verificationNotes: note.trim() } : {}) }),
      good ? ['The repair is finished', checking.fleetCarId ? 'The car is free again. The price is in the costs of the car.' : ''] : ['The work goes on', ''],
    );
    if (ok) setChecking(null);
  };

  const paper = (r: Repair) =>
    run(r.id, async () => {
      const { data } = await api.get(`/work-orders/${r.id}/pdf`, { responseType: 'blob', timeout: 60_000 });
      const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `${r.orderNumber}.pdf` });
      a.click();
      URL.revokeObjectURL(url);
    });

  const inGroup = (g: Group) => repairs?.filter((r) => stageOf(r.status).group === g).length;
  // What still needs somebody comes first.
  const list = (repairs ?? []).filter((r) => !only || stageOf(r.status).group === only).sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.createdAt.localeCompare(a.createdAt));
  const figure = (group: Group, label: string, dot: string) => ({ label: tx(label), dot, value: failed ? 0 : inGroup(group), on: only === group, onPress: () => { setOnly(only === group ? null : group); setShown(20); } });

  return (
    <div className="space-y-6 pb-20">
      <PageHead title={tx('Repairs')} text={tx('What is broken, what it costs, and when the car is ready')}>
        <Button onClick={() => setForm({ repair: null })}><Plus className="h-4 w-4" />{tx('New repair')}</Button>
      </PageHead>

      <Figures label={tx('Show only')} items={[figure('TODO', 'Not started', 'bg-text-faint'), figure('WORK', 'In progress', 'bg-info'), figure('PARTS', 'Waiting for parts', 'bg-warning'), figure('DONE', 'Finished', 'bg-success')]} />

      {failed && !repairs ? (
        <Card className="text-center"><p className="font-semibold">{tx('Connection problem')}</p><Button variant="outline" className="mt-4" onClick={load}>{tx('Try again')}</Button></Card>
      ) : !repairs ? (
        <div className="space-y-3" aria-busy><Skeleton className="h-32 rounded-2xl" /><Skeleton className="h-32 rounded-2xl" /></div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title={tx(only ? 'Nothing here' : 'No repair right now')}
          description={tx(only ? 'Press the number again to see all repairs.' : 'A car makes a noise or needs new brakes? Write it here. CarHub counts the price and keeps the history of the car.')}
          action={only ? undefined : <Button onClick={() => setForm({ repair: null })}><Plus className="h-4 w-4" />{tx('New repair')}</Button>}
        />
      ) : (
        <ul className="space-y-3">
          {list.slice(0, shown).map((r) => {
            const stage = stageOf(r.status);
            const steps = nextSteps(r);
            const open = isOpen(r);
            const urgent = open && (r.priority === 'URGENT' || r.priority === 'HIGH');
            return (
              <li key={r.id} className={cn('rounded-2xl border border-hairline bg-surface p-4 shadow-soft sm:p-5', busy === r.id && 'pointer-events-none opacity-60')}>
                <div className="flex gap-4">
                  {r.fleetCar && <CarPhoto src={r.fleetCar.imageUrl} alt="" className="hidden w-28 shrink-0 self-start sm:block" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <h2 className="text-lg font-semibold text-foreground">{carName(r) || tx('Another car')}</h2>
                      <span className={cn('rounded-full px-2.5 py-0.5 text-sm font-medium', stage.color)}>{tx(stage.word)}</span>
                      {urgent && <span className="inline-flex items-center gap-1 text-sm font-medium text-danger"><TriangleAlert className="h-4 w-4" />{tx(URGENCY[r.priority])}</span>}
                    </div>
                    <p className="mt-0.5 text-sm text-text-muted">
                      {r.fleetCar && <><bdi dir="ltr">{r.fleetCar.licensePlate}</bdi>, </>}
                      <bdi dir="ltr">{r.orderNumber}</bdi>, {fullDay(r.completedAt ?? r.createdAt)}
                    </p>
                    <p dir="auto" className="mt-2 line-clamp-3 whitespace-pre-line text-foreground">{r.description}</p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="text-lg font-semibold tabular text-foreground">{count(r.totalAmount, { maximumFractionDigits: 0 })} <span className="text-sm font-normal text-text-muted">{tx('MAD')}</span></p>
                    <p className="hidden text-sm text-text-muted sm:block">{fill(tx('work {w}, parts {p}'), { w: count(r.laborTotal, { maximumFractionDigits: 0 }), p: count(r.partsTotal, { maximumFractionDigits: 0 }) })}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
                  {steps.map((step, i) => (
                    <Button key={step.word} variant={i ? 'outline' : 'primary'} onClick={() => press(r, step)} className="max-sm:flex-1">{tx(step.word)}</Button>
                  ))}
                  <span className="flex flex-wrap items-center sm:ms-auto">
                    {open && <button type="button" onClick={() => setForm({ repair: r })} className={quiet}><Pencil className="h-4 w-4" />{tx('Change')}</button>}
                    <button type="button" onClick={() => paper(r)} className={quiet}><FileDown className="h-4 w-4" />PDF</button>
                    {open && !['READY_FOR_QUALITY_CHECK', 'QUALITY_CHECK'].includes(r.status) && <button type="button" onClick={() => setStopping(r)} className={cn(quiet, 'hover:text-danger')}>{tx('Stop')}</button>}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > shown && <div className="text-center"><Button variant="outline" onClick={() => setShown((n) => n + 20)}>{tx('Show more')}</Button></div>}

      {form && (
        <RepairForm
          repair={form.repair}
          carId={wanted}
          onClose={() => setForm(null)}
          onSaved={(isNew) => {
            setForm(null);
            setOnly(null);
            showToast('success', isNew ? 'Repair saved' : 'Repair updated', isNew ? 'You find it in the list.' : '');
            load();
          }}
        />
      )}

      <Modal isOpen={!!checking} onClose={() => setChecking(null)} title={tx('Final check')} description={checking ? carName(checking) : undefined}>
        <div className="space-y-5">
          <p className="text-foreground">{tx('Drive the car for a few minutes. Does everything work, and are all warning lights off?')}</p>
          <label className="block text-sm font-medium">
            {tx('Note (optional)')}
            <textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tx('For example: test of 10 km, no noise')} className="mt-1.5 w-full rounded-xl border border-hairline bg-surface px-4 py-3 text-base outline-none placeholder:text-text-faint focus:border-primary focus:ring-2 focus:ring-primary/20" />
          </label>
          <div className="grid gap-3">
            <Button size="lg" isLoading={busy === checking?.id} onClick={() => check(true)}><Check className="h-5 w-5" />{tx('Yes, the repair is finished')}</Button>
            <Button size="lg" variant="outline" disabled={busy === checking?.id} onClick={() => check(false)}>{tx('Not yet, the work goes on')}</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!link} onClose={() => setLink(null)} title={tx('Send the price')} description={link ? carName(link.repair) : undefined}>
        {link && (
          <div className="space-y-4">
            <p className="text-text-muted">{tx('The client opens this link, reads the price and accepts it. You get a message when the client says yes.')}</p>
            <p dir="ltr" className="break-all rounded-xl bg-surface-raised p-3 text-sm text-foreground">{link.url}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <a href={`https://wa.me/?text=${encodeURIComponent(`${tx('The price of your repair:')} ${link.url}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-action px-5 font-semibold text-action-foreground hover:bg-action-hover"><MessageCircle className="h-5 w-5" />WhatsApp</a>
              <Button size="lg" variant="outline" onClick={() => navigator.clipboard?.writeText(link.url).then(() => setCopied(true), () => undefined)}>{copied ? <Check className="h-5 w-5 text-success" /> : <Copy className="h-5 w-5" />}{tx(copied ? 'Copied' : 'Copy the link')}</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!stopping} onClose={() => setStopping(null)} title={tx('Stop this repair?')} description={stopping ? carName(stopping) : undefined} size="sm">
        <div className="space-y-5">
          <p className="text-text-muted">{tx('It stays in the list as cancelled. A stopped repair costs nothing and cannot start again.')}</p>
          <div className="grid grid-cols-2 gap-3">
            <Button size="lg" variant="outline" onClick={() => setStopping(null)}>{tx('Keep it')}</Button>
            <Button size="lg" variant="danger" onClick={async () => { if (stopping && (await move(stopping, 'CANCELLED', ['Repair cancelled', '']))) setStopping(null); }}>{tx('Stop')}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
