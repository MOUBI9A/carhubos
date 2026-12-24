"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AuthShell, authInput } from '@/components/AuthShell';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

export default function ResetPasswordPage() {
  const tx = useTx();
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [state, setState] = useState<'form' | 'sending' | 'done' | 'old' | 'failed'>('form');

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('token');
    setToken(value ?? '');
    if (!value) setState('old');
    // The link is a key: take it out of the address bar and the history.
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      await api.post('/auth/reset-password', { token, password });
      setState('done');
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      setState(code === 'RESET_LINK_INVALID' ? 'old' : 'failed');
    }
  };

  const linkButton =
    'inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-action px-6 text-base font-semibold text-action-foreground transition-colors hover:bg-action-hover';

  if (state === 'done') {
    return (
      <AuthShell title={tx('Your new password is saved')} subtitle={tx('You can log in with it now.')}>
        <Link href="/login" className={linkButton}>{tx('Log in')}</Link>
      </AuthShell>
    );
  }
  if (state === 'old') {
    return (
      <AuthShell title={tx('This link no longer works')} subtitle={tx('It is too old or was already used. Ask for a new one, it takes one minute.')}>
        <Link href="/forgot-password" className={linkButton}>{tx('Get a new link')}</Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={tx('Choose a new password')} subtitle={tx('At least 8 characters.')}>
      <form onSubmit={save} className="space-y-5">
        <label className="block space-y-2">
          <span className="text-sm font-medium text-foreground">{tx('New password')}</span>
          <input required type="password" minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={authInput} />
        </label>
        {state === 'failed' && <p role="alert" className="text-sm font-medium text-danger">{tx('It did not work. Wait one minute and try again.')}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={!token} isLoading={state === 'sending'}>{tx('Save the new password')}</Button>
      </form>
    </AuthShell>
  );
}
