"use client";

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';

/** "I do not need it any more", while the agency has not answered yet. One question first. */
export function CancelRequest({ path, onDone }: { path: string; onDone: () => void }) {
  const tx = useTx();
  const { showToast } = useToast();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    setBusy(true);
    try {
      await api.post(path);
      showToast('success', tx('Your request is cancelled'), '');
    } catch (err) {
      const answered = (err as { response?: { status?: number } }).response?.status === 409;
      showToast('danger', tx('Not cancelled'), tx(answered ? 'The agency already answered. Please call them.' : 'Please try again.'));
    } finally {
      setBusy(false);
      setSure(false);
      onDone();
    }
  };
  if (!sure) return <Button variant="ghost" onClick={() => setSure(true)}>{tx('Cancel my request')}</Button>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-foreground">{tx('Are you sure?')}</span>
      <Button variant="outline" onClick={() => setSure(false)}>{tx('No, go back')}</Button>
      <Button variant="danger" isLoading={busy} onClick={cancel}>{tx('Yes, cancel it')}</Button>
    </div>
  );
}
