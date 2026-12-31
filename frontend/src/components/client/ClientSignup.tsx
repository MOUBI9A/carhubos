"use client";

import { AcceptTerms } from '@/components/AcceptTerms';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { authInput } from '@/components/AuthShell';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { fill } from '@/lib/site';
import { cn } from '@/lib/utils';
import { SPACE, VISITOR } from '@/lib/visitor';

type Answer = { response?: { status?: number; data?: { code?: string } } };
const label = 'block space-y-2';
const word = 'block text-sm font-medium text-foreground';

/**
 * The account of somebody who rents cars. `space` is the key of the link an agency sent: then the phone is
 * known already, and the rental appears in the account.
 */
export function ClientSignup({ space, first }: { space?: string; first?: { name: string; email: string; agency: string } }) {
  const tx = useTx();
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [form, setForm] = useState({ name: first?.name ?? '', phone: '', email: first?.email ?? '', password: '' });
  const [visible, setVisible] = useState(false);
  const [offers, setOffers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  /** This email has an account: only its password is missing. */
  const [known, setKnown] = useState(false);

  // Somebody who asked for a car wrote these things a minute ago (components/market/RequestBox).
  useEffect(() => {
    if (space) return;
    try {
      const saved = JSON.parse(localStorage.getItem(VISITOR) ?? '{}');
      setForm((f) => ({ ...f, name: f.name || String(saved.name ?? ''), phone: String(saved.phone ?? ''), email: f.email || String(saved.email ?? '') }));
    } catch {
      // A private window: the fields stay empty.
    }
  }, [space]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setProblem('');
    if (key === 'email') setKnown(false);
    setForm((f) => ({ ...f, [key]: e.target.value }));
  };

  const enter = async () => {
    const { data } = await api.post('/auth/login', { email: form.email.trim(), password: form.password });
    if (data.needsCode) return router.push('/login');
    if (data.user.role !== 'RENTER') {
      await api.post('/auth/logout');
      setKnown(false);
      return setProblem('This email belongs to a person who works in an agency. Use another email.');
    }
    if (space) await api.post('/portal/join', { key: space });
    await refreshUser();
    router.push('/portal');
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return setProblem('Write your name.');
    if (!space && form.phone.replace(/\D/g, '').length < 8) return setProblem('Write a phone number the agency can call.');
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return setProblem('This email is not complete.');
    if (!known && form.password.length < 8) return setProblem('The password needs 8 letters or numbers, or more.');
    setBusy(true);
    setProblem('');
    try {
      if (known) return await enter();
      await api.post('/auth/register', { role: 'RENTER', name: form.name.trim(), email: form.email.trim(), password: form.password, ...(space ? { space, ...(offers ? { offers: true } : {}) } : { phone: form.phone.trim() }) });
      if (space) sessionStorage.setItem(SPACE, space);
      else sessionStorage.removeItem(SPACE);
      await refreshUser();
      router.push('/verify-email');
    } catch (err) {
      const { status, data } = (err as Answer).response ?? {};
      if (data?.code === 'LINK_USED') setProblem('This page is open already. Log in.');
      else if (status === 410) setProblem('This link does not work any more. Ask the agency to send you a new link.');
      else if (status === 409) {
        setKnown(true);
        setForm((f) => ({ ...f, password: '' }));
      } else if (status === 401) setProblem('The email or the password is not right.');
      else if (status === 429) setProblem('Too many tries. Wait one minute and try again.');
      else if (data?.code === 'EMAIL_VERIFICATION_REQUIRED') router.push('/verify-email');
      else setProblem('Connection problem. Check your internet and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={send} noValidate className="space-y-5">
      <label className={label}>
        <span className={word}>{tx('Your name')}</span>
        <input value={form.name} onChange={set('name')} autoComplete="name" maxLength={80} className={authInput} />
      </label>
      {!space && (
        <label className={label}>
          <span className={word}>{tx('Your phone')}</span>
          <input value={form.phone} onChange={set('phone')} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" maxLength={24} placeholder="06 12 34 56 78" className={cn(authInput, 'rtl:text-right')} />
        </label>
      )}
      <label className={label}>
        <span className={word}>{tx('Your email')}</span>
        <input value={form.email} onChange={set('email')} type="email" autoComplete="email" dir="ltr" maxLength={160} className={cn(authInput, 'rtl:text-right')} />
      </label>
      {known && <p role="status" className="rounded-xl bg-primary/10 px-4 py-3 text-sm font-medium text-foreground">{tx('You have an account with this email. Write its password.')}</p>}
      <div className="space-y-2">
        <label htmlFor="client-password" className={word}>{tx(known ? 'Your password' : 'Choose a password')}</label>
        <div className="relative">
          <input id="client-password" value={form.password} onChange={set('password')} type={visible ? 'text' : 'password'} autoComplete={known ? 'current-password' : 'new-password'} maxLength={200} className={cn(authInput, 'pe-12')} />
          <button type="button" onClick={() => setVisible((v) => !v)} aria-label={tx(visible ? 'Hide the password' : 'Show the password')} className="absolute end-1.5 top-1/2 inline-flex min-h-10 min-w-10 -translate-y-1/2 items-center justify-center rounded-lg text-text-muted hover:text-foreground">
            {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
        {known ? <Link href="/forgot-password" className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline">{tx('Forgot your password?')}</Link> : <p className="text-sm text-text-muted">{tx('8 letters or numbers, or more.')}</p>}
      </div>
      {space && first && !known && (
        <label className="flex cursor-pointer items-start gap-3 text-sm text-foreground">
          <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
          <span>{fill(tx('I would like birthday wishes, holiday wishes and offers from {agency}. I can stop at any time.'), { agency: first.agency })} <span className="text-text-muted">({tx('not required')})</span></span>
        </label>
      )}
      {problem && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{tx(problem)}</p>}
      <Button type="submit" size="lg" className="w-full" isLoading={busy}>{tx(known ? 'Log in' : 'Create my account')}</Button>
      {known ? null : <AcceptTerms className="text-sm leading-relaxed text-text-muted" />}
      <p className="text-sm text-text-muted">{tx('Free for clients. An agency sees your information only when you ask for its car.')} <Link href="/privacy" className="font-medium text-primary hover:underline">{tx('Privacy')}</Link></p>
    </form>
  );
}
