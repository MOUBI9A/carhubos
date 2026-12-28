"use client";

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, MessageCircle, Undo2 } from 'lucide-react';
import { PageHead } from '@/components/PageHead';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { cn } from '@/lib/utils';

type Lang = 'fr' | 'ar' | 'en';
type Kind = 'LATE' | 'RETURN' | 'PICKUP' | 'CONFIRM' | 'THANKS' | 'CHECK_IN' | 'BIRTHDAY' | 'SPECIAL_DAY' | 'LEVEL' | 'COME_BACK' | 'OFFER';
interface Message {
  /** A wish or an offer (Loyalty and offers), not a message about one rental. */
  careId?: string;
  bookingId: string;
  kind: Kind;
  client: string;
  car: string;
  plate: string;
  phone: string;
  locale: Lang;
  texts: Record<Lang, string>;
  sentAt: string | null;
}

const GROUPS: { kind: Kind; title: string }[] = [
  { kind: 'LATE', title: 'The car is late' },
  { kind: 'RETURN', title: 'The car comes back today or tomorrow' },
  { kind: 'PICKUP', title: 'The car is given today or tomorrow' },
  { kind: 'CONFIRM', title: 'New bookings to confirm' },
  { kind: 'CHECK_IN', title: 'Is everything OK with the car?' },
  { kind: 'THANKS', title: 'Say thank you' },
  { kind: 'BIRTHDAY', title: 'Birthdays' },
  { kind: 'SPECIAL_DAY', title: 'Special day' },
  { kind: 'LEVEL', title: 'New loyalty level' },
  { kind: 'COME_BACK', title: 'Come back' },
  { kind: 'OFFER', title: 'Offers' },
];
const LANGS: Lang[] = ['fr', 'ar', 'en'];
const idOf = (m: Message) => m.careId ?? `${m.bookingId}:${m.kind}`;

/** One message, ready to send. The text can be read, and its language changed, before WhatsApp opens. */
function Row({ message: m, onMark }: { message: Message; onMark: (m: Message, sent: boolean) => void }) {
  const tx = useTx();
  const [lang, setLang] = useState<Lang>(m.locale);
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:gap-6">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground"><span dir="auto">{m.client}</span></p>
        {m.car && <p dir="auto" className="text-sm text-text-muted">{m.car}{m.plate && <>, <span dir="ltr">{m.plate}</span></>}</p>}
        {!m.sentAt && (
          <>
            <p dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang} className="mt-2 whitespace-pre-line rounded-xl bg-surface-raised px-3 py-2 text-sm text-foreground [overflow-wrap:anywhere]">{m.texts[lang]}</p>
            <div role="group" aria-label={tx('Language of the message')} className="mt-2 inline-flex rounded-lg border border-border p-0.5">
              {LANGS.map((l) => (
                <button key={l} type="button" aria-pressed={l === lang} onClick={() => setLang(l)} className={cn('min-h-10 min-w-11 rounded-md px-2 text-xs font-semibold uppercase', l === lang ? 'bg-primary/10 text-primary' : 'text-text-muted hover:text-foreground')}>{l}</button>
              ))}
            </div>
          </>
        )}
      </div>
      {m.sentAt ? (
        <button type="button" onClick={() => onMark(m, false)} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 self-start text-sm font-medium text-text-muted hover:text-foreground">
          <Undo2 className="h-4 w-4 rtl:-scale-x-100" />{tx('Not sent')}
        </button>
      ) : (
        <a
          href={`https://wa.me/${m.phone}?text=${encodeURIComponent(m.texts[lang])}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onMark(m, true)}
          className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 text-sm font-semibold text-[#0b2b16] transition-colors hover:bg-[#1fbd5a]"
        >
          <MessageCircle className="h-5 w-5" />{tx('Open in WhatsApp')}
        </a>
      )}
    </li>
  );
}

/** Every day the right message for each client. CarHub writes it; a person sends it from the WhatsApp of the agency. */
export default function MessagesPage() {
  const tx = useTx();
  const { showToast } = useToast();
  const [list, setList] = useState<Message[] | null>(null);

  const load = useCallback(
    () =>
      api.get<Message[]>('/client-messages').then(
        ({ data }) => setList(data),
        () => {
          setList((now) => now ?? []);
          showToast('danger', tx('Connection problem'), tx('Please try again.'));
        },
      ),
    [showToast, tx],
  );
  useEffect(() => void load(), [load]);

  const mark = async (m: Message, sent: boolean) => {
    const put = (sentAt: string | null) => setList((now) => now?.map((x) => (idOf(x) === idOf(m) ? { ...x, sentAt } : x)) ?? null);
    put(sent ? new Date().toISOString() : null);
    try {
      if (m.careId) await api.post(`/care/waiting/${m.careId}`, { sent });
      else await api.post('/client-messages/mark', { bookingId: m.bookingId, kind: m.kind, sent });
    } catch {
      put(m.sentAt);
      showToast('danger', tx('Not saved'), tx('Please try again.'));
    }
  };

  if (!list) return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  const waiting = list.filter((m) => !m.sentAt);
  const done = list.filter((m) => m.sentAt);
  return (
    <div className="space-y-6 pb-20 sm:space-y-8">
      <PageHead title={tx('Messages for clients')} text={tx('CarHub writes the message. You press the button, and WhatsApp opens with the text. You send it yourself.')} />
      {!waiting.length && (
        <EmptyState icon={CheckCircle2} title={tx('No message to send now')} description={tx('New messages come here when a car is given, comes back or is late.')} />
      )}
      {GROUPS.map(({ kind, title }) => {
        const rows = waiting.filter((m) => m.kind === kind);
        if (!rows.length) return null;
        return (
          <Card key={kind} className="p-4 sm:p-6">
            <h2 className="text-base font-semibold text-foreground">{tx(title)} <span className="font-normal text-text-muted">({rows.length})</span></h2>
            <ul className="divide-y divide-hairline">{rows.map((m) => <Row key={idOf(m)} message={m} onMark={mark} />)}</ul>
          </Card>
        );
      })}
      {done.length > 0 && (
        <Card className="p-4 sm:p-6">
          <h2 className="text-base font-semibold text-foreground">{tx('Opened in WhatsApp')} <span className="font-normal text-text-muted">({done.length})</span></h2>
          <ul className="divide-y divide-hairline">{done.map((m) => <Row key={idOf(m)} message={m} onMark={mark} />)}</ul>
        </Card>
      )}
    </div>
  );
}
