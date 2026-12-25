"use client";

import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { useTx } from '@/i18n/tx';

/** Opens the share window of the phone; on a computer it copies the link. */
export function ShareButton({ title, url: to }: { title: string; url: string }) {
  const tx = useTx();
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = new URL(to, window.location.origin).href;
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title, url });
      } catch {
        // Closing the share window is not a mistake.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(tx('Copy the link'), url);
    }
  };
  return (
    <button type="button" onClick={share} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold hover:border-primary">
      {copied ? <Check className="h-4 w-4 text-success" /> : <Share2 className="h-4 w-4" />}
      <span aria-live="polite">{copied ? tx('Link copied') : tx('Share')}</span>
    </button>
  );
}
