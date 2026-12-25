"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import api from '@/lib/api';
import type { BookingCustomer } from '@/app/(owner)/dashboard/bookings/types';

/** Finds clients on the server while the person types: an agency can have thousands. */
export function useClientSearch(on: boolean) {
  const [found, setFound] = useState<BookingCustomer[]>([]);
  // The chosen or new client stays in the list, whatever is typed later.
  const [kept, setKept] = useState<BookingCustomer | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const turn = useRef(0);

  const ask = useCallback((text: string) => {
    const mine = ++turn.current;
    api.get<{ items: BookingCustomer[] }>('/customers', { params: { page: 1, limit: 30, ...(text ? { search: text } : {}) } }).then(
      ({ data }) => mine === turn.current && setFound(data.items),
      () => {},
    );
  }, []);
  const find = useCallback(
    (text: string) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => ask(text.trim()), text ? 200 : 0);
    },
    [ask],
  );
  useEffect(() => {
    if (!on) return;
    setKept(null);
    ask('');
    return () => clearTimeout(timer.current);
  }, [on, ask]);

  return { clients: kept ? [kept, ...found.filter((c) => c.id !== kept.id)] : found, find, keep: setKept };
}
