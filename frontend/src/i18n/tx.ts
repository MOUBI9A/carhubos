"use client";

import { useCallback } from 'react';
import { useLocale } from 'next-intl';
import { say, type Tx } from './store';

export { isOurText, loadTexts, say as translate, type Tx } from './store';

/** Short interface texts in the language of the reader. The words are in dictionary.ts. */
export function useTx(): Tx {
  const locale = useLocale();
  return useCallback((text: string) => say(text, locale), [locale]);
}
