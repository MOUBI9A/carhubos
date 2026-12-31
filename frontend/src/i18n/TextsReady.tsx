"use client";

import { use } from 'react';
import { useLocale } from 'next-intl';
import { loadTexts, shelf } from './store';

/**
 * The page comes from the server with its words already in it, so it can be seen at once. Before its code
 * starts to work it needs the file with the short texts; this waits for it without hiding the page.
 * A "not found" page is drawn by the browser alone, where the script of the layout never runs: then the file is asked for here.
 */
export function TextsReady({ version, children }: { version: string; children: React.ReactNode }) {
  const locale = useLocale();
  if (typeof window !== 'undefined' && !shelf()[locale]) {
    const coming = (window as { __CARHUB_TEXTS_COMING?: Promise<void> }).__CARHUB_TEXTS_COMING;
    use(coming ?? loadTexts(locale, version));
  }
  return children;
}
