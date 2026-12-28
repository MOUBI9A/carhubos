"use client";

import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AccountModal } from '@/components/AccountWindow';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

/**
 * The master account opens every agency. Until it asks for a code at login, every page of the
 * admin says so. It does not block the work: the person turns it on with the phone in the hand.
 */
export function AdminCodeNotice() {
  const tx = useTx();
  const [on, setOn] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);

  const look = () => api.get<{ on: boolean }>('/auth/two-step').then(({ data }) => setOn(data.on), () => setOn(null));
  useEffect(() => {
    void look();
  }, []);

  if (on !== false) return null;
  return (
    <>
      <div role="alert" className="mb-6 flex flex-col gap-4 rounded-2xl border border-danger/40 bg-danger/10 p-4 sm:flex-row sm:items-center sm:p-5">
        <ShieldAlert className="h-7 w-7 shrink-0 text-danger" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">{tx('This account opens every agency, and only a password protects it.')}</p>
          <p className="mt-1 text-sm text-text-muted">{tx('Turn on the code at login. It takes two minutes, with your phone.')}</p>
        </div>
        <Button variant="danger" className="shrink-0" onClick={() => setOpen(true)}>{tx('Turn on the code')}</Button>
      </div>
      <AccountModal isOpen={open} onClose={() => { setOpen(false); void look(); }} />
    </>
  );
}
