"use client";

import Link from 'next/link';
import { useTx } from '@/i18n/tx';

/** Under the button that makes an account: the rules are one press away, in the language of the reader. */
export function AcceptTerms({ className }: { className?: string }) {
  const tx = useTx();
  const link = (href: string, words: string) => (
    <Link key={href} href={href} target="_blank" className="font-medium text-primary hover:underline">{words}</Link>
  );
  const parts = tx('By creating an account you accept the {terms} and the {privacy} rules.').split(/(\{terms\}|\{privacy\})/);
  return (
    <p className={className ?? 'text-center text-sm leading-relaxed text-text-muted'}>
      {parts.map((part) => (part === '{terms}' ? link('/terms', tx('terms of use')) : part === '{privacy}' ? link('/privacy', tx('Privacy').toLowerCase()) : part))}
    </p>
  );
}
