"use client";

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { NO_RULES, readRules, type PriceRules } from './price';

/** The price rules of the agency. Until they arrive, the plain price counts. */
export function usePrices(when = true): PriceRules {
  const [rules, setRules] = useState<PriceRules>(NO_RULES);
  useEffect(() => {
    if (!when) return;
    let live = true;
    api
      .get('/prices')
      .then(({ data }) => live && setRules(readRules(data)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [when]);
  return rules;
}
