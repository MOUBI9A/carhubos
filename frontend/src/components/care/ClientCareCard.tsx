"use client";

import { useCallback, useEffect, useState } from 'react';
import { Cake, Gift, Mail, Medal, MessageCircle, Phone, StickyNote, Trash2 } from 'lucide-react';
import { Can } from '@/components/Can';
import { Switch } from '@/components/care/Switch';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { CONTACT, DAY_NAME, WHY, type Benefit, type ClientCare, type Contact } from '@/lib/care';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { justExplained } from '@/lib/demo';
import { fill } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';

const ICON = { EMAIL: Mail, WHATSAPP: MessageCircle, CALL: Phone, NOTE: StickyNote } as const;
const field = 'mt-1.5 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

export function useClientCare(id: string) {
  const [care, setCare] = useState<ClientCare | null>(null);
  const load = useCallback(() => {
    api.get<ClientCare>(`/care/clients/${id}`).then((r) => setCare(r.data), () => {});
  }, [id]);
  useEffect(load, [load]);
  return { care, setCare, load };
}
type Care = ReturnType<typeof useClientCare>;

/** What this client pays less, the birthday, and yes or no to wishes and offers. */
export function ClientCareCard({ id, state: { care, setCare, load } }: { id: string; state: Care }) {
  const tx = useTx();
  const dates = useDates();
  const { can } = useAuth();
  const { showToast } = useToast();
  const [giving, setGiving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState('10');
  if (!care) return null;
  const b = care.benefit;
  const failed = () => !justExplained() && showToast('danger', tx('Not saved'), tx('Check your internet and try again.'));
  const say = async (ok: boolean) => {
    setCare({ ...care, offersOk: ok });
    try {
      await api.put(`/care/clients/${id}/offers`, { ok });
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string } } }).response?.data?.code;
      if (code === 'CLIENT_SAID_NO') showToast('danger', tx('This client said no'), tx('Only the client can change it.'));
      else failed();
    }
    load();
  };
  const give = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post<Benefit>(`/care/clients/${id}/gifts`, { percent: Math.min(50, Math.max(1, Number(percent || 1))), days: 60 });
      setCare({ ...care, benefit: data });
      setGiving(false);
    } catch {
      failed();
    } finally {
      setBusy(false);
    }
  };
  const takeBack = async () => {
    try {
      const { data } = await api.delete<Benefit>(`/care/clients/${id}/gifts`);
      setCare({ ...care, benefit: data });
    } catch {
      failed();
    }
  };

  return (
    <Card>
      <CardTitle>{tx('Loyalty')}</CardTitle>
      <div className="mt-4 space-y-4">
        {care.loyalty && (
          <div className="flex items-start gap-3">
            <Medal className={cn('mt-0.5 h-5 w-5 shrink-0', b.level ? 'text-primary' : 'text-text-faint')} aria-hidden />
            <div>
              <p className="font-medium text-foreground">{b.level ? fill(tx('Level {n}: {off}% less on every rental'), { n: b.level, off: b.levelOff }) : tx('No level yet')}</p>
              {b.next && <p className="text-sm text-text-muted">{fill(tx(b.next.rentals === 1 ? '1 more rental for {off}% less' : '{n} more rentals for {off}% less'), { n: b.next.rentals, off: b.next.off })}</p>}
            </div>
          </div>
        )}
        <div className="flex items-start gap-3">
          <Gift className={cn('mt-0.5 h-5 w-5 shrink-0', b.gift ? 'text-primary' : 'text-text-faint')} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-foreground">{b.gift ? fill(tx('{n}% less until {day}'), { n: b.gift.percent, day: dates.medium(b.gift.until.slice(0, 10)) }) : tx('No gift now')}</p>
            {b.gift && <p className="text-sm text-text-muted">{tx(WHY[b.gift.why] ?? 'gift')}</p>}
            {can('payment.verify') && (b.gift
              ? <button type="button" onClick={takeBack} className="inline-flex min-h-10 items-center text-sm font-semibold text-danger hover:underline">{tx('Take the gift back')}</button>
              : <button type="button" onClick={() => setGiving(true)} className="inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline">{tx('Give a gift')}</button>)}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Cake className={cn('h-5 w-5 shrink-0', care.birthDate ? 'text-primary' : 'text-text-faint')} aria-hidden />
          <p className={care.birthDate ? 'font-medium text-foreground' : 'text-sm text-text-muted'}>{care.birthDate ? dates.dayMonth(care.birthDate.slice(5, 10)) : tx('Date of birth not written')}</p>
        </div>
        <div className="flex items-center gap-3 border-t border-hairline pt-3">
          <div className="min-w-0 flex-1">
            <p className="font-medium text-foreground">{tx('Wishes and offers')}</p>
            <p className="text-sm text-text-muted">{tx(care.offersOk === true ? 'The client said yes' : care.offersOk === false ? 'The client said no' : 'Ask the client first')}</p>
          </div>
          <Switch on={care.offersOk === true} label={tx('The client said yes to wishes and offers')} disabled={!can('customer.manage')} onChange={say} />
        </div>
      </div>
      {giving && (
        <Modal isOpen onClose={() => setGiving(false)} title={tx('Give a gift')} description={tx('A discount for the next rental of this client. It works for 60 days, one time.')} size="sm">
          <form onSubmit={give} className="space-y-5">
            <label className="block text-sm text-text-muted">{tx('Discount in %')}<input autoFocus value={percent} onChange={(e) => setPercent(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" dir="ltr" className={cn(field, 'h-12')} /></label>
            <Button type="submit" size="lg" className="w-full" isLoading={busy}>{tx('Give the gift')}</Button>
          </form>
        </Modal>
      )}
    </Card>
  );
}

/** Every message, call and note, the newest first. */
export function ContactHistory({ id, state: { care, load } }: { id: string; state: Care }) {
  const tx = useTx();
  const dates = useDates();
  const { showToast } = useToast();
  const [writing, setWriting] = useState<'NOTE' | 'CALL' | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  if (!care) return null;
  const failed = () => !justExplained() && showToast('danger', tx('Not saved'), tx('Check your internet and try again.'));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api.post(`/care/clients/${id}/notes`, { kind: writing, text: text.trim() });
      setText('');
      setWriting(null);
      load();
    } catch {
      failed();
    } finally {
      setBusy(false);
    }
  };
  const remove = async (c: Contact) => {
    try {
      await api.delete(`/care/notes/${c.id}`);
      load();
    } catch {
      failed();
    }
  };
  const rows = all ? care.history : care.history.slice(0, 6);
  const words = (c: Contact) => (c.kind === 'SPECIAL_DAY' && c.text ? tx(DAY_NAME[c.text] ?? c.text) : c.text);
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{tx('Contacts with this client')}</h2>
          <p className="mt-0.5 text-sm text-text-muted">{tx('Messages, calls and notes. Only your team sees them.')}</p>
        </div>
        <Can right="customer.manage">
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setWriting('CALL')}><Phone className="h-4 w-4" />{tx('I called')}</Button>
            <Button variant="outline" onClick={() => setWriting('NOTE')}><StickyNote className="h-4 w-4" />{tx('Add a note')}</Button>
          </div>
        </Can>
      </div>
      <Card className="mt-4 p-0">
        {!rows.length ? <p className="p-5 text-sm text-text-muted">{tx('Nothing yet. The messages CarHub sends to this client appear here.')}</p> : (
          <ul className="divide-y divide-hairline">
            {rows.map((c) => {
              const Icon = ICON[c.channel];
              return (
                <li key={c.id} className="flex items-start gap-4 px-5 py-4">
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-text-muted" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-foreground">{tx(CONTACT[c.kind] ?? c.kind)}{c.percent ? <span className="text-success">, {fill(tx('{n}% less'), { n: c.percent })}</span> : null}{c.state === 'WAITING' && <span className="font-normal text-warning">, {tx('waiting')}</span>}</p>
                    {c.text && <p dir="auto" className="mt-0.5 whitespace-pre-line text-sm text-foreground [overflow-wrap:anywhere]">{words(c)}</p>}
                    <p className="mt-0.5 text-sm text-text-muted">{dates.full(c.at)}{c.by && <>, <span dir="auto">{c.by}</span></>}</p>
                  </div>
                  {(c.kind === 'NOTE' || c.kind === 'CALL') && <Can right="customer.manage"><button type="button" onClick={() => remove(c)} aria-label={tx('Delete')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-text-faint hover:text-danger"><Trash2 className="h-4 w-4" /></button></Can>}
                </li>
              );
            })}
          </ul>
        )}
        {!all && care.history.length > 6 && <div className="border-t border-hairline p-3 text-center"><Button variant="ghost" onClick={() => setAll(true)}>{tx('Show more')} ({care.history.length - 6})</Button></div>}
      </Card>
      {writing && (
        <Modal isOpen onClose={() => setWriting(null)} title={tx(writing === 'CALL' ? 'What did you say on the phone?' : 'Add a note')} size="sm">
          <form onSubmit={save} className="space-y-5">
            <textarea autoFocus aria-label={tx('Your words')} value={text} onChange={(e) => setText(e.target.value)} dir="auto" rows={4} maxLength={1000} placeholder={tx('For example: comes back in July with the family, wants a big car.')} className={cn(field, 'mt-0 py-3')} />
            <Button type="submit" size="lg" className="w-full" isLoading={busy} disabled={!text.trim()}>{tx('Save')}</Button>
          </form>
        </Modal>
      )}
    </section>
  );
}
