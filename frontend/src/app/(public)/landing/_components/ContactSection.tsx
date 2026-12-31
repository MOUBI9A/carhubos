"use client";

import React, { useId, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Mail, MessageCircle, Send } from 'lucide-react';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

const EMPTY = { name: '', agency: '', phone: '', email: '', message: '', website: '' };
type Key = keyof typeof EMPTY;

const TEXTAREA =
  'flex min-h-24 w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm';
const LINK = 'inline-flex min-h-10 items-center text-sm font-medium text-text-muted underline decoration-hairline underline-offset-4 transition-colors hover:text-foreground';

/** "Talk to us": WhatsApp, an email, or a short form that arrives in CarHub (Admin, Messages from agencies). */
export default function ContactSection({ email, whatsapp }: { email: string; whatsapp: string }) {
  const uid = useId();
  const tx = useTx();
  const [form, setForm] = useState(EMPTY);
  const [state, setState] = useState<'write' | 'busy' | 'sent'>('write');
  const [problem, setProblem] = useState('');

  const chat = `https://wa.me/${whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(tx('Hello, I have a car rental agency. I would like to know more about CarHub.'))}`;
  const letter = `mailto:${email}?subject=${encodeURIComponent(tx('A question about CarHub'))}`;

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (state === 'busy') return;
    if (!form.phone.trim() && !form.email.trim()) return setProblem(tx('Leave a phone number or an email, so we can answer.'));
    setProblem('');
    setState('busy');
    try {
      const filled = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]).filter(([, value]) => value));
      await api.post('/public/contact', { ...filled, locale: document.documentElement.lang });
      setState('sent');
    } catch (err) {
      // What the person wrote stays in the form.
      const answer = (err as { response?: { status?: number; data?: { message?: unknown } } }).response;
      const said = answer?.data?.message;
      if (answer?.status === 429) setProblem(tx('Too many messages today. Please write to us on WhatsApp.'));
      else setProblem(typeof said === 'string' ? tx(said) : tx('Your message did not go out. Try again, or write to us on WhatsApp.'));
      setState('write');
    }
  };

  const field = (key: Key, label: string, more: React.ComponentProps<'input'> & { note?: string }) => {
    const { note, ...input } = more;
    return (
      <div className="space-y-2">
        <Label htmlFor={`${uid}-${key}`}>
          {tx(label)} {note && <span className="font-normal text-text-muted">{tx(note)}</span>}
        </Label>
        <Input id={`${uid}-${key}`} name={key} value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} className="h-11" {...input} />
      </div>
    );
  };

  return (
    <section id="contact" className="relative scroll-mt-24 border-t border-hairline py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mx-auto mb-10 max-w-2xl text-center md:mb-14">
          <h2 className="display mb-5 text-4xl text-foreground md:text-5xl lg:text-6xl">{tx('Talk to us')}</h2>
          <p className="mx-auto max-w-lg text-lg leading-relaxed text-text-muted">{tx('Tell us about your agency. We show you the product and answer your questions.')}</p>
        </div>

        <Card variant="default" padding="none" className="mx-auto max-w-5xl overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-2">
            <div className="flex flex-col border-b border-hairline p-6 sm:p-8 md:p-12 lg:border-b-0 lg:border-e">
              <AgencyImage slot="hero" src="/img/agency-storefront.webp" alt="" ratio="16 / 9" rounded="rounded-xl" className="mb-8 hidden shadow-soft sm:block" />
              <h3 className="mb-4 text-base font-semibold text-foreground">{tx('The fastest way')}</h3>
              <div className="space-y-3">
                <a href={chat} target="_blank" rel="noopener noreferrer" className="inline-flex h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-[#25D366] px-6 text-sm font-semibold text-[#0b2b16] transition-colors hover:bg-[#20bd5c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  {tx('Write on WhatsApp')}
                </a>
                <a href={letter} className="inline-flex h-14 w-full items-center justify-center gap-2.5 rounded-xl border border-hairline px-6 text-sm font-semibold text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  {tx('Send an email')}
                </a>
              </div>
              <div className="mt-6 flex flex-col">
                <a href={letter} className={LINK}>{email}</a>
                <a href={chat} target="_blank" rel="noopener noreferrer" dir="ltr" className={`${LINK} rtl:justify-end`}>{whatsapp}</a>
              </div>
              <p className="mt-auto pt-6 text-sm text-text-muted">{tx('We usually answer within a day.')}</p>
            </div>

            <div className="p-6 sm:p-8 md:p-12">
              {state === 'sent' ? (
                <div role="status" className="flex h-full flex-col items-center justify-center gap-3 py-10 text-center">
                  <CheckCircle2 className="h-12 w-12 text-success" aria-hidden="true" />
                  <p className="text-xl font-semibold text-foreground">{tx('Thank you. Your message is with us.')}</p>
                  <p className="max-w-xs text-text-muted">{tx('We answer you by phone, WhatsApp or email.')}</p>
                  <Link href="/demo" prefetch={false} className="mt-3 inline-flex min-h-11 items-center font-semibold text-primary hover:underline">{tx('Try the demo')}</Link>
                </div>
              ) : (
                <form onSubmit={send} className="space-y-5">
                  <h3 className="text-base font-semibold text-foreground">{tx('Or write to us here')}</h3>
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    {field('name', 'Full name', { required: true, minLength: 2, maxLength: 80, autoComplete: 'name', placeholder: 'Yasmine El Amrani' })}
                    {field('agency', 'Agency name', { maxLength: 120, autoComplete: 'organization', placeholder: 'Atlas Rent A Car', note: '(optional)' })}
                    {field('phone', 'Phone or WhatsApp', { type: 'tel', maxLength: 24, autoComplete: 'tel', placeholder: '06 12 34 56 78', dir: 'ltr' })}
                    {field('email', 'Email', { type: 'email', maxLength: 160, autoComplete: 'email', placeholder: 'nom@agence.ma', dir: 'ltr' })}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`${uid}-message`}>{tx('Message')} <span className="font-normal text-text-muted">{tx('(optional)')}</span></Label>
                    <textarea id={`${uid}-message`} name="message" rows={3} maxLength={1000} dir={form.message ? 'auto' : undefined} value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} placeholder={tx('How many cars do you have? In which city?')} className={TEXTAREA} />
                  </div>
                  {/* No person sees this field; a program that fills everything gives itself away. */}
                  <div className="absolute -start-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
                    <input tabIndex={-1} autoComplete="off" name="website" aria-label="website" value={form.website} onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))} />
                  </div>
                  {problem && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{problem}</p>}
                  <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={state === 'busy'}>
                    <Send className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
                    {tx('Send message')}
                  </Button>
                  <p className="text-sm text-text-muted">{tx('We use this only to answer you.')} <Link href="/privacy" className="font-medium text-primary hover:underline">{tx('Privacy')}</Link></p>
                </form>
              )}
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}
