"use client";

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { CheckCircle2, MessageSquareText } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * "Tell us what is hard": a few words go to the people who make CarHub, with the page the person is on.
 * It is in the menu of everybody who works in an agency, and it also works inside the demo.
 */
export function TellUs({ className, onOpen }: { className?: string; onOpen?: () => void }) {
  const tx = useTx();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [state, setState] = useState<'write' | 'busy' | 'sent' | 'failed'>('write');

  const close = () => {
    setOpen(false);
    if (state === 'sent') {
      setText('');
      setState('write');
    }
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 3) return;
    setState('busy');
    try {
      await api.post('/feedback', { text: text.trim(), page: pathname });
      setState('sent');
    } catch {
      setState('failed');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
        className={cn('flex h-10 w-full items-center gap-3 rounded-xl px-3 text-start text-[0.9375rem] font-medium text-text-muted transition-colors hover:bg-surface-raised hover:text-foreground', className)}
      >
        <MessageSquareText className="h-5 w-5 shrink-0" strokeWidth={1.9} />
        <span className="truncate">{tx('Tell us what is hard')}</span>
      </button>
      <Modal isOpen={open} onClose={close} title={tx('Tell us what is hard')} description={state === 'sent' ? undefined : tx('Something you did not find, did not understand, or that takes too long. We read every message.')} size="sm">
        {state === 'sent' ? (
          <div className="space-y-5 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-success" strokeWidth={1.5} />
            <p className="text-base font-medium text-foreground">{tx('Thank you. Your message is with us.')}</p>
            <Button className="w-full" onClick={close}>{tx('Close')}</Button>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-4">
            <label className="block text-sm font-medium text-foreground">
              {tx('Your message')}
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={5}
                maxLength={1000}
                dir="auto"
                placeholder={tx('For example: I cannot find where to print the contract.')}
                className="mt-2 w-full rounded-xl border border-input bg-surface px-4 py-3 text-base text-foreground outline-none placeholder:text-text-faint focus:border-primary"
              />
            </label>
            {state === 'failed' && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{tx('The message did not leave. Check the internet and try again.')}</p>}
            <Button type="submit" className="w-full" size="lg" isLoading={state === 'busy'} disabled={text.trim().length < 3}>{tx('Send')}</Button>
          </form>
        )}
      </Modal>
    </>
  );
}
