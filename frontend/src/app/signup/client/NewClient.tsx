"use client";

import Link from 'next/link';
import { AuthShell } from '@/components/AuthShell';
import { ClientSignup } from '@/components/client/ClientSignup';
import { useTx } from '@/i18n/tx';

export function NewClient() {
  const tx = useTx();
  return (
    <AuthShell title={tx('Create a client account')} subtitle={tx('Write your information one time. After that, you ask for a car with one button.')}>
      <ClientSignup />
      <p className="mt-8 text-base text-text-muted">
        {tx('Do you have an account?')} <Link href="/login" className="font-semibold text-primary hover:underline">{tx('Log in')}</Link>
        <br />
        {tx('Do you have a rental agency?')} <Link href="/signup" className="font-semibold text-primary hover:underline">{tx('Create your agency for free')}</Link>
      </p>
    </AuthShell>
  );
}
