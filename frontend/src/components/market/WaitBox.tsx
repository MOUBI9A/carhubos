"use client";

import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import api from '@/lib/api';
import { useTx } from '@/i18n/tx';
import { fill, type AgencySite } from '@/lib/site';

const field = 'mt-1.5 h-12 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none placeholder:text-text-faint focus:border-primary focus:ring-2 focus:ring-primary/30 aria-[invalid=true]:border-danger';
const PERSON = 'carhub_visitor';

/** No car is free: a name and a phone number, and the agency calls when there is one. */
export function WaitBox({ site, from, to, type }: { site: AgencySite; from: string; to: string; type?: string }) {
  const tx = useTx();
  const [form, setForm] = useState({ name: '', phone: '', website: '' });
  const [wrong, setWrong] = useState<'name' | 'phone' | null>(null);
  const [state, setState] = useState<'ready' | 'sending' | 'sent' | 'many' | 'failed'>('ready');

  // Only this browser keeps the name and the phone, for the next time.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PERSON) ?? '{}');
      setForm((f) => ({ ...f, name: String(saved.name ?? ''), phone: String(saved.phone ?? '') }));
    } catch {
      // A private window: the fields stay empty.
    }
  }, []);
  // Other days are another question.
  useEffect(() => setState('ready'), [from, to, type]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad = !form.name.trim() ? 'name' : form.phone.replace(/\D/g, '').length < 8 ? 'phone' : null;
    setWrong(bad);
    if (bad) return document.getElementById(`wait-${bad}`)?.focus();
    setState('sending');
    try {
      await api.post(`/public/sites/${encodeURIComponent(site.slug)}/waiting`, { from, to, type: type || undefined, name: form.name.trim(), phone: form.phone.trim(), website: form.website || undefined });
      setState('sent');
    } catch (err) {
      setState((err as { response?: { status?: number } }).response?.status === 429 ? 'many' : 'failed');
    }
  };

  if (state === 'sent') {
    return (
      <div role="status" className="mx-auto mt-6 max-w-md">
        <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
        <p className="mt-3 text-lg font-semibold">{tx('You are on the list')}</p>
        <p className="mt-1 text-text-muted">{site.isDemo ? tx('This is an example agency: nobody will call you.') : fill(tx('{agency} calls you on {phone} when a car is free.'), { agency: site.name, phone: `\u2066${form.phone}\u2069` })}</p>
      </div>
    );
  }
  const input = (key: 'name' | 'phone', label: string, more: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="block text-sm font-medium">
      {tx(label)}
      <input id={`wait-${key}`} value={form[key]} aria-invalid={wrong === key} onChange={(e) => { setForm((f) => ({ ...f, [key]: e.target.value })); if (wrong === key) setWrong(null); }} className={field} {...more} />
    </label>
  );
  return (
    <form onSubmit={send} noValidate className="mx-auto max-w-xl text-start">
      <p className="text-center text-text-muted">{fill(tx('Leave your phone number. {agency} calls you when a car is free on these days.'), { agency: site.name })}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {input('name', 'Your name', { autoComplete: 'name', maxLength: 80 })}
        {input('phone', 'Your phone', { type: 'tel', dir: 'ltr', autoComplete: 'tel', maxLength: 24, placeholder: '06 12 34 56 78' })}
      </div>
      <input tabIndex={-1} aria-hidden autoComplete="off" value={form.website} onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))} name="website" className="absolute h-0 w-0 opacity-0" />
      <div aria-live="polite">
        {(wrong || state === 'many' || state === 'failed') && <p className="mt-3 text-sm font-medium text-danger">{tx(wrong ? 'Write your name and a phone number.' : state === 'many' ? 'You already sent many requests today. Please call the agency.' : 'The request was not sent. Check your internet and try again.')}</p>}
      </div>
      <button type="submit" disabled={state === 'sending'} className="mt-5 min-h-12 w-full rounded-xl bg-primary px-5 font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60">{tx('Call me when a car is free')}</button>
    </form>
  );
}
