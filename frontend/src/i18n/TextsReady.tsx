"use client";

import { use } from 'react';
import { useLocale } from 'next-intl';
import { shelf } from './store';

/**
 * The page comes from the server with its words already in it, so it can be seen at once. Before its code
 * starts to work it needs the file with the short texts; this waits for it without hiding the page.
 */
export function TextsReady({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  if (typeof window !== 'undefined' && !shelf()[locale]) {
    const coming = (window as { __CARHUB_TEXTS_COMING?: Promise<void> }).__CARHUB_TEXTS_COMING;
    if (coming) use(coming);
  }
  return children;
}
