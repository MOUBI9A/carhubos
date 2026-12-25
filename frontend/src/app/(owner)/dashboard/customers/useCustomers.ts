"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import api from '@/lib/api';
import type { Customer } from './types';

export type CustomerFilter = 'ALL' | 'ACTIVE' | 'BLACKLISTED';
type Page = { items: Customer[]; total: number };
type Summary = { total: number; active: number; blacklisted: number; totalBookings: number };

const PAGE = 50;
const ask = (search: string, status: CustomerFilter, page: number, limit = PAGE) =>
  api.get<Page>('/customers', { params: { page, limit, ...(search ? { search } : {}), ...(status !== 'ALL' ? { status } : {}) } }).then((r) => r.data);

/** The list comes in pieces of 50, and the search looks at every client on the server, not only at the ones on the screen. */
export function useCustomers(query: string, status: CustomerFilter) {
  const [data, setData] = useState<Customer[] | null>(null);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<Summary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const pages = useRef(1);
  const turn = useRef(0);

  // Wait until the person stops typing.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      setError(null);
      const [list, numbers] = await Promise.all([ask(search, status, 1), api.get<Summary>('/customers/summary')]);
      // A slow answer for an older word must not cover the newer one.
      if (mine !== turn.current) return;
      pages.current = 1;
      setData(list.items);
      setTotal(list.total);
      setStats(numbers.data);
    } catch (err: any) {
      if (mine === turn.current) setError(err?.response?.data?.message || err?.message || 'Failed to load customers');
    } finally {
      if (mine === turn.current) setIsLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const more = async () => {
    const mine = turn.current;
    setIsLoadingMore(true);
    try {
      const next = await ask(search, status, pages.current + 1);
      if (mine !== turn.current) return;
      pages.current += 1;
      setData((list) => [...(list ?? []), ...next.items.filter((c) => !list?.some((x) => x.id === c.id))]);
    } finally {
      setIsLoadingMore(false);
    }
  };

  return { data, total, stats, isLoading, isLoadingMore, error, refetch: load, more };
}

/** Everybody, for the file. */
export async function allCustomers(): Promise<Customer[]> {
  const list: Customer[] = [];
  for (let page = 1; page <= 200; page++) {
    const { items, total } = await ask('', 'ALL', page, 500);
    list.push(...items);
    if (!items.length || list.length >= total) break;
  }
  return list;
}
