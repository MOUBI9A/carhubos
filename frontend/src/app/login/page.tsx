"use client";

import { useState } from 'react';
import Link from 'next/link';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AuthShell, authInput } from '@/components/AuthShell';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

export default function LoginPage() {
  const { login, loginCode } = useAuth();
  const t = useTranslations('auth');
  const tx = useTx();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // With the second step on: the proof that the password was right.
  const [ticket, setTicket] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [lost, setLost] = useState(false);

  const problem = (err: unknown, wrong: string) => {
    const status = (err as { response?: { status?: number } })?.response?.status;
    return status === 401 || status === 400
      ? wrong
      : status === 429
        ? (err as { response?: { data?: { code?: string } } }).response?.data?.code === 'TOO_MANY_TRIES'
          ? 'Too many wrong passwords. Wait 15 minutes, or choose a new password.'
          : 'Too many tries. Wait one minute and try again.'
        : 'Connection problem. Check your internet and try again.';
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const next = await login(email.trim(), password);
      if (next) {
        setTicket(next);
        setBusy(false);
      }
    } catch (err) {
      setError(problem(err, 'The email or the password is not right.'));
      setBusy(false);
    }
  };

  const again = (why: string | null = null) => {
    setTicket(null);
    setCode('');
    setLost(false);
    setPassword('');
    setError(why);
  };

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket) return;
    setBusy(true);
    setError(null);
    try {
      await loginCode(ticket, code.trim());
    } catch (err) {
      const answer = (err as { response?: { status?: number; data?: { code?: string } } })?.response;
      if (answer?.data?.code === 'LOGIN_AGAIN') again('Too much time passed. Type your password again.');
      else if (answer?.data?.code === 'WAIT_15') setError('Too many wrong codes. Wait 15 minutes and try again.');
      else setError(problem(err, 'This code is not right. Wait for the next one and try again.'));
      setCode('');
      setBusy(false);
    }
  };

  if (ticket)
    return (
      <AuthShell
        title={tx('One more step')}
        subtitle={tx(lost ? 'Write one of the emergency codes you saved. Each one works one time.' : 'Open the code app on your phone and write the 6 digits next to CarHub.')}
      >
        <form onSubmit={submitCode} className="space-y-5">
          <label className="block space-y-2">
            <span className="block text-sm font-medium text-foreground">{tx(lost ? 'Emergency code' : 'Code from your phone')}</span>
            <input
              key={String(lost)}
              required
              autoFocus
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              {...(lost ? { maxLength: 12, autoComplete: 'off', autoCapitalize: 'characters', placeholder: 'ABCDE-12345' } : { maxLength: 7, inputMode: 'numeric' as const, autoComplete: 'one-time-code', placeholder: '123 456' })}
              className={cn(authInput, 'text-center text-xl tracking-[0.25em] tabular')}
            />
          </label>
          {error && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{tx(error)}</p>}
          <Button type="submit" size="lg" className="w-full" isLoading={busy}>{t('signIn')}</Button>
        </form>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 text-sm font-medium">
          <button type="button" onClick={() => { setLost(!lost); setCode(''); setError(null); }} className="text-primary hover:underline">{tx(lost ? 'I have my phone' : 'I do not have my phone')}</button>
          <button type="button" onClick={() => again()} className="text-text-muted hover:text-foreground">{tx('Back')}</button>
        </div>
        {lost && <p className="mt-6 text-sm text-text-muted">{tx('No phone and no codes? Write to support@carhub.codes from the email of your account.')}</p>}
      </AuthShell>
    );

  return (
    <AuthShell title={t('signIn')} subtitle={t('loginSub')}>
      <form onSubmit={submit} className="space-y-5">
        <label className="block space-y-2">
          <span className="block text-sm font-medium text-foreground">{t('email')}</span>
          <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={authInput} placeholder={t('emailPlaceholder')} />
        </label>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="password" className="text-sm font-medium text-foreground">{t('password')}</label>
            <Link href="/forgot-password" className="-my-2 inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline">{tx('Forgot your password?')}</Link>
          </div>
          <div className="relative">
            <input id="password" required type={visible ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={cn(authInput, 'pe-12')} />
            <button
              type="button"
              onClick={() => setVisible((v) => !v)}
              aria-label={tx(visible ? 'Hide the password' : 'Show the password')}
              className="absolute end-1.5 top-1/2 -translate-y-1/2 inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg p-2.5 text-text-muted transition-colors hover:text-foreground"
            >
              {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {error && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{tx(error)}</p>}
        <Button type="submit" size="lg" className="w-full" isLoading={busy}>{t('signIn')}</Button>
      </form>
      <p className="mt-8 text-base text-text-muted">
        {tx('New here?')}{' '}
        <Link href="/signup" className="font-semibold text-primary hover:underline">{tx('Create your agency for free')}</Link>
        <span aria-hidden> · </span>
        <Link href="/demo" prefetch={false} className="font-semibold text-primary hover:underline">{tx('Try the demo')}</Link>
        <br />
        {tx('Do you rent cars for yourself?')}{' '}
        <Link href="/signup/client" className="font-semibold text-primary hover:underline">{tx('Create a client account')}</Link>
      </p>
    </AuthShell>
  );
}
