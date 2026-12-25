"use client";

import { useCallback } from 'react';
import { useLocale } from 'next-intl';
import { translate, type Tx } from './dictionary';

export { isOurText, translate, type Tx } from './dictionary';

/** Short interface texts in the language of the reader. The words are in dictionary.ts. */
export function useTx(): Tx {
  const locale = useLocale();
  return useCallback((text: string) => translate(text, locale), [locale]);
}
