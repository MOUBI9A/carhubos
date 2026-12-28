"use client";

import { Mail, MessageCircle } from 'lucide-react';
import { useTx } from '@/i18n/tx';

const EMAIL = 'support@carhub.codes';
const PHONE = '+212 616-880653';

const QUESTIONS: Array<[string, string]> = [
  ['I did not get the email to confirm my account', 'Look in the spam folder first. Then log in and press “Send again”.'],
  ['I forgot my password', 'On the log in page, press “Forgot your password?”. We send you a link to choose a new one.'],
  ['Someone new works in my agency', 'Open My agency, then Team, then “Add a person”. Each person gets their own login.'],
  ['A client did not pay yet', 'Open Money, then Payments and costs. “To check” shows what is still open.'],
];

export default function SupportPage() {
  const tx = useTx();
  const card = 'flex items-start gap-4 rounded-2xl border border-hairline bg-surface p-6 transition-colors hover:border-primary/50';
  return (
    <div className="mx-auto max-w-3xl px-6 py-14 sm:py-20">
      <h1 className="font-display text-4xl text-foreground sm:text-5xl">{tx('We help you')}</h1>
      <p className="mt-4 text-lg leading-relaxed text-text-muted">{tx('Write to us in English, French or Arabic. Tell us what you wanted to do and what you see on the screen.')}</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <a href={`mailto:${EMAIL}`} className={card}>
          <Mail className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
          <span>
            <span className="block font-semibold text-foreground">{tx('Email')}</span>
            <span className="block text-text-muted" dir="ltr">{EMAIL}</span>
          </span>
        </a>
        <a href={`https://wa.me/${PHONE.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" className={card}>
          <MessageCircle className="mt-0.5 h-6 w-6 shrink-0 text-success" />
          <span>
            <span className="block font-semibold text-foreground">WhatsApp</span>
            <span className="block text-text-muted" dir="ltr">{PHONE}</span>
          </span>
        </a>
      </div>
      <h2 className="mt-14 text-2xl font-semibold text-foreground">{tx('Quick answers')}</h2>
      <dl className="mt-4 divide-y divide-hairline">
        {QUESTIONS.map(([q, a]) => (
          <div key={q} className="py-5">
            <dt className="font-semibold text-foreground">{tx(q)}</dt>
            <dd className="mt-1.5 leading-relaxed text-text-muted">{tx(a)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
