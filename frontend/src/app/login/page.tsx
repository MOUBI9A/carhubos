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
  const { login } = useAuth();
  const t = useTranslations('auth');
  const tx = useTx();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setError(
        status === 401 || status === 400
          ? 'The email or the password is not right.'
          : status === 429
            ? 'Too many tries. Wait one minute and try again.'
            : 'Connection problem. Check your internet and try again.',
      );
      setBusy(false);
    }
  };

  return (
    <AuthShell title={t('signIn')} subtitle={t('loginSub')}>
      <form onSubmit={submit} className="space-y-5">
        <label className="block space-y-2">
          <span className="text-sm font-medium text-foreground">{t('email')}</span>
          <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={authInput} placeholder={t('emailPlaceholder')} />
        </label>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="password" className="text-sm font-medium text-foreground">{t('password')}</label>
            <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">{tx('Forgot your password?')}</Link>
          </div>
          <div className="relative">
            <input id="password" required type={visible ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={cn(authInput, 'pe-12')} />
            <button
              type="button"
              onClick={() => setVisible((v) => !v)}
              aria-label={tx(visible ? 'Hide the password' : 'Show the password')}
              className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2.5 text-text-muted transition-colors hover:text-foreground"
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
      </p>
    </AuthShell>
  );
}
