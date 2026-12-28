"use client";

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarHeart, Cake, CarFront, HeartHandshake, Medal, Megaphone, MessageCircle, Plus, Sparkles, Trash2 } from 'lucide-react';
import { DayOfYear } from '@/components/DayOfYear';
import { PageHead } from '@/components/PageHead';
import { Switch } from '@/components/care/Switch';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useFormatter } from '@/i18n/format';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { DAY_NAME, GROUPS, type AutoKind, type CareOverview, type CareSettings, type Offer } from '@/lib/care';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { justExplained } from '@/lib/demo';
import { fill } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';
import { NewOffer } from './NewOffer';

const box = 'h-11 rounded-xl border border-border bg-surface px-3 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

/** A small number inside a sentence, saved when the person leaves it. */
function Num({ value, min, max, label, disabled, onSave }: { value: number; min: number; max: number; label: string; disabled: boolean; onSave: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      dir="ltr"
      disabled={disabled}
      value={text}
      onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 3))}
      onBlur={() => {
        const n = Math.min(max, Math.max(min, Number(text || min)));
        setText(String(n));
        if (n !== value) onSave(n);
      }}
      className={cn(box, 'w-16 text-center font-semibold')}
    />
  );
}

export default function CarePage() {
  const tx = useTx();
  const format = useFormatter();
  const dates = useDates();
  const { can } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<CareOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [writing, setWriting] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const mayChange = can('settings.manage');

  const load = useCallback(() => {
    setFailed(false);
    api.get<CareOverview>('/care').then((r) => setData(r.data), () => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (failed) return <Card className="py-14 text-center"><p className="font-semibold">{tx('This page could not load')}</p><Button variant="outline" className="mt-4" onClick={load}>{tx('Try again')}</Button></Card>;
  if (!data) return <div className="space-y-6" aria-busy><Skeleton className="h-16 w-72 rounded-xl" /><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>;

  const s = data.settings;
  const save = async (part: Partial<Omit<CareSettings, 'auto'>> & { auto?: Partial<Record<AutoKind, boolean>> }) => {
    setSaving(true);
    try {
      const { data: settings } = await api.put<CareSettings>('/care/settings', part);
      setData((d) => d && { ...d, settings });
    } catch {
      if (!justExplained()) showToast('danger', tx('Not saved'), tx('Check your internet and try again.'));
    } finally {
      setSaving(false);
    }
  };
  const setOffers = (campaigns: Offer[]) => setData((d) => d && { ...d, campaigns });
  const stop = async (id: string) => {
    try {
      setOffers((await api.post<Offer[]>(`/care/offers/${id}/stop`)).data);
    } catch {
      if (!justExplained()) showToast('danger', tx('Not saved'), tx('Check your internet and try again.'));
    }
  };
  const locked = saving || !mayChange;
  const nothingOn = !Object.values(s.auto).some(Boolean);
  const chosen = [...s.days.map((d) => tx(DAY_NAME[d])), ...s.ownDays.map((d) => d.name)];

  const lines: { kind: AutoKind; icon: React.ElementType; title: string; text: React.ReactNode }[] = [
    { kind: 'CHECK_IN', icon: CarFront, title: 'During the rental', text: tx('The day after the car left: “Is everything OK with the car?”') },
    {
      kind: 'BIRTHDAY', icon: Cake, title: 'Birthday',
      text: <>{tx('A wish, and a gift for the next rental:')} <span className="whitespace-nowrap"><Num value={s.birthdayOff} min={0} max={50} label={tx('Birthday gift in %')} disabled={locked} onSave={(birthdayOff) => save({ birthdayOff })} /> {tx('% less')}</span></>,
    },
    {
      kind: 'SPECIAL_DAY', icon: CalendarHeart, title: 'Special days',
      text: <>{chosen.length ? chosen.join(`${tx(',')} `) : tx('No day is chosen.')} {mayChange && <button type="button" onClick={() => setChoosing(true)} className="inline-flex min-h-10 items-center font-semibold text-primary hover:underline">{tx('Choose the days')}</button>}</>,
    },
    {
      kind: 'COME_BACK', icon: HeartHandshake, title: 'Come back',
      text: <>{tx('No rental for')} <span className="whitespace-nowrap"><Num value={s.comeBackDays} min={30} max={730} label={tx('Days without a rental')} disabled={locked} onSave={(comeBackDays) => save({ comeBackDays })} /> {tx('days')}</span>{tx(': “We miss you”, and a gift of')} <span className="whitespace-nowrap"><Num value={s.comeBackOff} min={0} max={50} label={tx('“Come back” gift in %')} disabled={locked} onSave={(comeBackOff) => save({ comeBackOff })} /> %</span></>,
    },
    { kind: 'LEVEL', icon: Medal, title: 'New loyalty level', text: tx(s.loyalty ? 'A thank you when the client reaches a new level.' : 'Turn on the loyalty levels first (below).') },
  ];

  const level = (i: number, part: Partial<{ rentals: number; off: number }>) => save({ levels: s.levels.map((l, n) => (n === i ? { ...l, ...part } : l)) });

  return (
    <div className="space-y-8 pb-20">
      <PageHead title={tx('Loyalty and offers')} text={tx('Keep in touch with your clients, so they come back to you.')}>
        {mayChange && <Button onClick={() => setWriting(true)}><Megaphone className="h-4 w-4" />{tx('New offer')}</Button>}
      </PageHead>

      {nothingOn && mayChange && (
        <div className="flex flex-col gap-4 rounded-2xl border border-primary/25 bg-primary/[0.07] p-5 sm:flex-row sm:items-center sm:p-6">
          <Sparkles className="h-8 w-8 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-foreground">{tx('CarHub can write to your clients by itself')}</p>
            <p className="mt-0.5 text-sm text-text-muted">{tx('Birthday, Eid, “is the car OK?”, “come back”, and a discount for loyal clients. You can change everything after.')}</p>
          </div>
          <Button size="lg" isLoading={saving} onClick={() => save({ loyalty: true, auto: { CHECK_IN: true, BIRTHDAY: true, SPECIAL_DAY: true, COME_BACK: true, LEVEL: true } })}>{tx('Turn everything on')}</Button>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { n: data.rented ? `${Math.round((data.cameBack / data.rented) * 100)} %` : '–', name: 'came back', help: fill(tx('{n} of {all} clients rented 2 times or more'), { n: data.cameBack, all: data.rented }) },
          { n: format.number(data.saidYes), name: 'said yes to offers', help: fill(tx('of {n} clients'), { n: data.clients }) },
          { n: format.number(data.away), name: 'do not come any more', help: fill(tx('no rental for {n} days'), { n: s.comeBackDays }) },
          { n: format.number(data.sent.email + data.sent.whatsapp + data.sent.call), name: 'contacts this month', help: fill(tx('{a} emails, {b} WhatsApp, {c} calls'), { a: data.sent.email, b: data.sent.whatsapp, c: data.sent.call }) },
        ].map((x) => (
          <div key={x.name} className="rounded-2xl border border-hairline bg-surface p-4 sm:p-5">
            <dt className="text-sm text-text-muted">{tx(x.name)}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{x.n}</dd>
            <dd className="mt-1 text-xs text-text-muted">{x.help}</dd>
          </div>
        ))}
      </dl>

      {data.waiting.whatsapp > 0 && (
        <Link href="/dashboard/messages" className="flex min-h-14 items-center gap-3 rounded-2xl border border-hairline bg-surface px-5 py-3 font-semibold text-foreground hover:border-primary">
          <MessageCircle className="h-5 w-5 shrink-0 text-success" />
          <span className="flex-1">{fill(tx(data.waiting.whatsapp === 1 ? '1 WhatsApp message is ready for a client' : '{n} WhatsApp messages are ready for clients'), { n: data.waiting.whatsapp })}</span>
          <span className="text-sm text-primary">{tx('Open')}</span>
        </Link>
      )}

      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-foreground">{tx('Automatic messages')}</h2>
        <p className="mt-1 text-sm text-text-muted">{tx('A client with an email gets it by itself. For the others, the message waits in “Messages for clients” and you send it on WhatsApp.')}</p>
        <ul className="mt-3 divide-y divide-hairline">
          {lines.map(({ kind, icon: Icon, title, text }) => (
            <li key={kind} className="flex items-start gap-4 py-4">
              <Icon className="mt-2 h-6 w-6 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0 flex-1 py-1.5">
                <p className="font-semibold text-foreground">{tx(title)}</p>
                <div className="mt-0.5 text-sm leading-relaxed text-text-muted">{text}</div>
              </div>
              <Switch on={s.auto[kind]} label={tx(title)} disabled={locked} onChange={(on) => save({ auto: { [kind]: on } })} />
            </li>
          ))}
        </ul>
        <p className="rounded-xl bg-surface-raised px-4 py-3 text-sm text-text-muted">{tx('Wishes and offers go only to clients who said yes. They can say yes when they sign the contract, in their page, or to you. The law asks for it.')}</p>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-foreground">{tx('Loyalty levels')}</h2>
            <p className="mt-1 text-sm text-text-muted">{tx('The more a client rents, the less they pay. The price of a new booking changes by itself.')}</p>
          </div>
          <Switch on={s.loyalty} label={tx('Loyalty levels')} disabled={locked} onChange={(loyalty) => save({ loyalty })} />
        </div>
        <ul className={cn('mt-4 grid gap-3 md:grid-cols-3', !s.loyalty && 'opacity-60')}>
          {s.levels.map((l, i) => (
            <li key={i} className="rounded-2xl border border-hairline p-4">
              <p className="flex items-center gap-2 font-semibold text-foreground"><Medal className="h-5 w-5 text-primary" aria-hidden />{fill(tx('Level {n}'), { n: i + 1 })}</p>
              <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-text-muted">{tx('From')} <Num value={l.rentals} min={(s.levels[i - 1]?.rentals ?? 0) + 1} max={(s.levels[i + 1]?.rentals ?? 501) - 1} label={fill(tx('Rentals for level {n}'), { n: i + 1 })} disabled={locked} onSave={(rentals) => level(i, { rentals })} /> {tx('rentals')}</p>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-text-muted">{tx('pays')} <Num value={l.off} min={1} max={50} label={fill(tx('Discount of level {n} in %'), { n: i + 1 })} disabled={locked} onSave={(off) => level(i, { off })} /> {tx('% less')}</p>
              <p className="mt-3 text-sm text-foreground">{fill(tx(data.levels[i] === 1 ? '1 client today' : '{n} clients today'), { n: data.levels[i] ?? 0 })}</p>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-foreground">{tx('Birthdays in the next 14 days')}</h2>
        {data.birthdays.length ? (
          <ul className="mt-2 divide-y divide-hairline">
            {data.birthdays.map((b) => (
              <li key={b.id}>
                <Link href={`/dashboard/customers/${b.id}`} className="flex min-h-14 items-center gap-4 py-2 hover:text-primary">
                  <Cake className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                  <span dir="auto" className="min-w-0 flex-1 truncate font-medium text-foreground">{b.name}</span>
                  <span className="text-end text-sm text-text-muted">{dates.dayMonth(b.md)}{b.yes !== true && <span className="block text-warning">{tx(b.yes === false ? 'said no to messages' : 'did not say yes yet')}</span>}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-text-muted">{tx('Nobody. Write the date of birth of your clients, or read it with the camera from their ID card.')}</p>
        )}
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-foreground">{tx('Your offers')}</h2>
          {mayChange && <Button variant="outline" onClick={() => setWriting(true)}><Plus className="h-4 w-4" />{tx('New offer')}</Button>}
        </div>
        {data.campaigns.length ? (
          <ul className="mt-2 divide-y divide-hairline">
            {data.campaigns.map((o) => (
              <li key={o.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:gap-6">
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="whitespace-pre-line font-medium text-foreground [overflow-wrap:anywhere]">{o.text}</p>
                  <p className="mt-1 text-sm text-text-muted">{dates.medium(o.createdAt.slice(0, 10))}{tx(',')} {tx(GROUPS.find((g) => g.id === o.group)?.name ?? '')}{o.percent > 0 && o.until && <>{tx(',')} {fill(tx('{n}% less until {day}'), { n: o.percent, day: dates.medium(o.until.slice(0, 10)) })}</>}</p>
                </div>
                <div className="shrink-0 text-sm sm:text-end">
                  <p className="font-semibold text-foreground">{fill(tx('{n} sent'), { n: o.sent })}{o.percent > 0 && <span className="text-success">{tx(',')} {fill(tx(o.rentals === 1 ? '1 rental' : '{n} rentals'), { n: o.rentals })}</span>}</p>
                  {o.stoppedAt ? <p className="text-text-muted">{tx('Stopped')}</p> : o.waiting > 0 && <p className="text-text-muted">{fill(tx('{n} waiting'), { n: o.waiting })} {mayChange && <button type="button" onClick={() => stop(o.id)} className="inline-flex min-h-10 items-center font-semibold text-danger hover:underline">{tx('Stop')}</button>}</p>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-text-muted">{tx('No offer yet. For example: “This weekend, all small cars cost less.”')}</p>
        )}
      </Card>

      {writing && <NewOffer emailsADay={data.emailsADay} onClose={() => setWriting(false)} onSent={(c) => { setOffers(c); setWriting(false); }} />}
      {choosing && <Days first={s} busy={saving} onClose={() => setChoosing(false)} onSave={async (d) => { await save(d); setChoosing(false); }} />}
    </div>
  );
}

function Days({ first, busy, onClose, onSave }: { first: CareSettings; busy: boolean; onClose: () => void; onSave: (d: Pick<CareSettings, 'days' | 'ownDays'>) => void }) {
  const tx = useTx();
  const [days, setDays] = useState(first.days);
  const [own, setOwn] = useState(first.ownDays);
  const change = (i: number, part: Partial<{ name: string; on: string }>) => setOwn(own.map((d, n) => (n === i ? { ...d, ...part } : d)));
  return (
    <Modal isOpen onClose={onClose} title={tx('Special days')} description={tx('Your clients who said yes get a short wish on these days.')}>
      <div className="grid gap-2">
        {Object.entries(DAY_NAME).map(([id, name]) => (
          <label key={id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-4 has-checked:border-primary has-checked:bg-primary/5">
            <input type="checkbox" checked={days.includes(id)} onChange={() => setDays(days.includes(id) ? days.filter((d) => d !== id) : [...days, id])} className="h-5 w-5 accent-primary" />
            <span className="font-medium text-foreground">{tx(name)}</span>
          </label>
        ))}
      </div>
      <h3 className="mt-6 font-semibold text-foreground">{tx('Your own days')}</h3>
      <div className="mt-2 grid gap-4">
        {own.map((d, i) => (
          <div key={i} className="grid gap-2 rounded-xl border border-hairline p-3">
            <div className="flex items-end gap-2">
              <label className="min-w-0 flex-1 text-sm text-text-muted">{tx('Name of the day')}<input value={d.name} onChange={(e) => change(i, { name: e.target.value })} maxLength={60} placeholder={tx('For example: our agency is 5 years old')} className={cn(box, 'mt-1.5 w-full')} /></label>
              <button type="button" onClick={() => setOwn(own.filter((_, n) => n !== i))} aria-label={tx('Delete')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-text-muted hover:text-danger"><Trash2 className="h-5 w-5" /></button>
            </div>
            <DayOfYear label={tx('Every year on')} value={d.on} onChange={(on) => change(i, { on })} />
          </div>
        ))}
        {own.length < 6 && <Button type="button" variant="outline" onClick={() => setOwn([...own, { name: '', on: '01-01' }])}><Plus className="h-4 w-4" />{tx('Add a day')}</Button>}
      </div>
      <Button size="lg" className="mt-6 w-full" isLoading={busy} onClick={() => onSave({ days, ownDays: own.filter((d) => d.name.trim()) })}>{tx('Save')}</Button>
    </Modal>
  );
}
