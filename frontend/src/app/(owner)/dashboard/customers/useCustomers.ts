"use client";

import { useState, useEffect, useCallback, useRef } from 'react';
import api from '@/lib/api';
import type { Customer, CustomerStatus } from './types';

const PAGE_SIZE = 20;

interface CustomersPageResponse {
  items: Customer[];
  total: number;
  page: number;
  limit: number;
}

export interface UseCustomersOptions {
  status?: CustomerStatus;
  /**
   * true = paginated envelope mode ({items,total,page,limit}, Load more).
   * false = legacy bare-array full-list mode (stats strip, CSV export,
   * pickers). Defaults to true only for the (search, options) call style
   * used by the directory page; object-only/no-arg legacy calls stay bare.
   */
  paginate?: boolean;
}

/**
 * Customers list hook merging PR #51 pagination with #57 server-side status.
 * Call styles:
 *  - useCustomers(search, { status }) → paginated envelope, server search+status
 *  - useCustomers({ status }) / useCustomers() → bare full list (legacy contract)
 */
export function useCustomers(
  searchOrOptions: string | UseCustomersOptions = '',
  maybeOptions?: UseCustomersOptions,
) {
  const search = typeof searchOrOptions === 'string' ? searchOrOptions : '';
  const options: UseCustomersOptions | undefined =
    typeof searchOrOptions === 'string' ? maybeOptions : searchOrOptions;
  const status = options?.status;
  const paginate =
    options?.paginate ??
    (typeof searchOrOptions === 'string' && maybeOptions !== undefined);

  const [data, setData] = useState<Customer[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const fetchPage = useCallback(
    async (targetPage: number, append: boolean) => {
      try {
        if (append) setIsLoadingMore(true);
        // Skeleton only on first-ever load; refetches/search changes update in place.
        else if (!hasLoadedRef.current) setIsLoading(true);
        setError(null);
        if (!paginate) {
          // Legacy bare-array contract; status filters server-side when provided.
          const res = await api.get<Customer[]>(
            '/customers',
            status ? { params: { status } } : undefined,
          );
          setData(res.data);
          setTotal(res.data.length);
          setPage(1);
        } else {
          const res = await api.get<CustomersPageResponse>('/customers', {
            params: {
              page: targetPage,
              limit: PAGE_SIZE,
              ...(search ? { search } : {}),
              ...(status ? { status } : {}),
            },
          });
          setData((prev) =>
            append && prev ? [...prev, ...res.data.items] : res.data.items,
          );
          setTotal(res.data.total);
          setPage(res.data.page);
        }
        hasLoadedRef.current = true;
      } catch (err: any) {
        console.error('Customers fetch error:', err);
        setError(
          err?.response?.data?.message || err?.message || 'Failed to load customers',
        );
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [search, status, paginate],
  );

  useEffect(() => {
    fetchPage(1, false);
  }, [fetchPage]);

  const loadMore = useCallback(() => {
    if (isLoadingMore || !paginate) return;
    fetchPage(page + 1, true);
  }, [fetchPage, page, isLoadingMore, paginate]);

  const hasMore = paginate ? (data?.length ?? 0) < total : false;

  return {
    data,
    total,
    hasMore,
    isLoading,
    isLoadingMore,
    error,
    refetch: () => fetchPage(1, false),
    loadMore,
  };
}
