"use client";

import { useState } from 'react';
import Link from 'next/link';
import { AuthShell, authInput } from '@/components/AuthShell';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { mailboxFor } from '@/lib/mailbox';

export default function ForgotPasswordPage() {
  const tx = useTx();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'form' | 'sending' | 'sent' | 'failed'>('form');

  const mailbox = mailboxFor(email);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setState('sent');
    } catch {
      setState('failed');
    }
  };

  if (state === 'sent') {
    return (
      <AuthShell title={tx('Look at your emails')} subtitle={`${tx('If this email has an account, a link is on its way:')} ${email}`}>
        <p className="text-base leading-relaxed text-text-muted">{tx('The link works for 1 hour. No email? Look in the spam folder, or try again.')}</p>
        {mailbox && (
          <a href={mailbox.url} target="_blank" rel="noreferrer" className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-action px-5 py-3 text-sm font-semibold text-action-foreground shadow-sm transition-colors hover:bg-action-hover">
            {tx('Open my email')} ({mailbox.name})
          </a>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => setState('form')}>{tx('Try again')}</Button>
          <Link href="/login" className="inline-flex min-h-11 items-center px-2 font-semibold text-primary hover:underline">{tx('Back to log in')}</Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={tx('Forgot your password?')} subtitle={tx('Write your email. We send you a link to choose a new password.')}>
      <form onSubmit={send} className="space-y-5">
        <label className="block space-y-2">
          <span className="text-sm font-medium text-foreground">{tx('Email')}</span>
          <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={authInput} placeholder="name@agency.com" />
        </label>
        {state === 'failed' && <p role="alert" className="text-sm font-medium text-danger">{tx('It did not work. Wait one minute and try again.')}</p>}
        <Button type="submit" size="lg" className="w-full" isLoading={state === 'sending'}>{tx('Send me the link')}</Button>
      </form>
      <Link href="/login" className="mt-4 inline-flex min-h-11 items-center font-semibold text-primary hover:underline">{tx('Back to log in')}</Link>
    </AuthShell>
  );
}
