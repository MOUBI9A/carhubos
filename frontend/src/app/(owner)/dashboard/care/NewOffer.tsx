"use client";

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { GROUPS, type Offer } from '@/lib/care';
import { useToast } from '@/lib/contexts/ToastContext';
import { justExplained } from '@/lib/demo';
import { fill } from '@/lib/site';
import { cn } from '@/lib/utils';

const PROBLEM: Record<string, string> = {
  NO_TEXT: 'Write the offer in a few words.',
  TOO_MANY_OFFERS: 'Four offers in 30 days is the most. Too many messages make clients leave.',
  NOBODY: 'Nobody in this group said yes to offers yet.',
  EXAMPLE: 'This is an example agency: nothing is sent.',
};
const field = 'mt-1.5 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

/** Who, what, how much less. The number of people is on the button, so nobody sends by mistake. */
export function NewOffer({ emailsADay, onClose, onSent }: { emailsADay: number; onClose: () => void; onSent: (offers: Offer[]) => void }) {
  const tx = useTx();
  const { showToast } = useToast();
  const [group, setGroup] = useState('ALL');
  const [text, setText] = useState('');
  const [percent, setPercent] = useState('10');
  const [days, setDays] = useState('30');
  const [reach, setReach] = useState<{ email: number; whatsapp: number; days: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let on = true;
    setReach(null);
    api.get('/care/reach', { params: { group } }).then((r) => on && setReach(r.data), () => on && setProblem(tx('Connection problem')));
    return () => {
      on = false;
    };
  }, [group, tx]);

  const people = (reach?.email ?? 0) + (reach?.whatsapp ?? 0);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      const { data } = await api.post<Offer[]>('/care/offers', { text: text.trim(), group, percent: Math.min(50, Number(percent || 0)), days: Math.min(365, Math.max(1, Number(days || 30))) });
      showToast('success', tx('Your offer is on its way'), tx('You can follow it on this page.'));
      onSent(data);
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string } } }).response?.data?.code ?? '';
      if (!justExplained()) setProblem(tx(PROBLEM[code] ?? 'The offer was not sent. Check your internet and try again.'));
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={tx('New offer')} description={tx('One short message to your clients. Only people who said yes get it.')}>
      <form onSubmit={send} className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm text-text-muted">{tx('For whom?')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {GROUPS.map((g) => (
              <label key={g.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border px-4 py-3 has-checked:border-primary has-checked:bg-primary/5">
                <input type="radio" name="group" checked={group === g.id} onChange={() => { setProblem(''); setGroup(g.id); }} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
                <span><span className="block font-medium text-foreground">{tx(g.name)}</span><span className="block text-sm text-text-muted">{tx(g.help)}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block text-sm text-text-muted">
          {tx('Your message')}
          <textarea value={text} onChange={(e) => setText(e.target.value)} dir="auto" rows={3} maxLength={400} placeholder={tx('For example: This weekend, all small cars cost less. We are happy to see you again!')} className={cn(field, 'py-3')} />
          <span className="mt-1 block">{tx('CarHub writes the hello, the discount and the name of your agency. Links are not possible.')}</span>
        </label>
        <div className="grid grid-cols-2 items-end gap-3">
          <label className="block text-sm text-text-muted">{tx('Discount in % (0 = none)')}<input value={percent} onChange={(e) => setPercent(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" dir="ltr" className={cn(field, 'h-12')} /></label>
          <label className="block text-sm text-text-muted">{tx('Valid for (days)')}<input value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" dir="ltr" disabled={!Number(percent)} className={cn(field, 'h-12 disabled:opacity-50')} /></label>
        </div>
        <p aria-live="polite" className="rounded-xl bg-surface-raised px-4 py-3 text-sm text-foreground">
          {!reach ? '…' : !people ? tx('Nobody in this group said yes to offers yet.') : (
            <>
              {fill(tx('{a} by email, {b} on WhatsApp (you press send).'), { a: reach.email, b: reach.whatsapp })}
              {reach.days > 1 && <span className="block text-text-muted">{fill(tx('Emails go out {n} a day, so this takes about {days} days.'), { n: emailsADay, days: reach.days })}</span>}
            </>
          )}
        </p>
        {problem && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{problem}</p>}
        <Button type="submit" size="lg" className="w-full" isLoading={busy} disabled={!people || text.trim().length < 5}>{people ? fill(tx(people === 1 ? 'Send to 1 client' : 'Send to {n} clients'), { n: people }) : tx('Send')}</Button>
      </form>
    </Modal>
  );
}
