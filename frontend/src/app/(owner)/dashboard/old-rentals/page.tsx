"use client";

import { useEffect, useState } from 'react';
import { FileSpreadsheet, History, PenLine, Search } from 'lucide-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Can } from '@/components/Can';
import { ImportModal } from '@/components/ImportModal';
import { Figures, PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { useFormatter } from '@/i18n/format';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { OldRentalForm } from '../customers/OldRentalForm';
import { OldRentalRow } from '../customers/OldRentalRow';
import type { OldRental } from '../customers/types';

type Answer = { items: OldRental[]; total: number; all: number; clients: number; from: string | null; to: string | null };

/** The rentals from the years before CarHub, from Excel or from paper, so an old client is never a stranger. */
export default function OldRentalsPage() {
  const tx = useTx();
  const format = useFormatter();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [excel, setExcel] = useState(false);
  const [paper, setPaper] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const { data, isLoading, isError, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['old-rentals', search],
    queryFn: ({ pageParam }) => api.get<Answer>('/old-rentals', { params: { page: pageParam, ...(search ? { search } : {}) } }).then((r) => r.data),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.length * 50 < last.total ? pages.length + 1 : undefined),
    placeholderData: (before) => before,
  });
  const head = data?.pages[0];
  const items = data?.pages.flatMap((p) => p.items) ?? [];
  const years = head?.from && head.to ? [...new Set([head.from.slice(0, 4), head.to.slice(0, 4)])].join('–') : '–';
  const buttons = (
    <Can right="customer.manage">
      <Button variant="outline" onClick={() => setPaper(true)}><PenLine className="h-4 w-4" />{tx('From paper')}</Button>
      <Button onClick={() => setExcel(true)}><FileSpreadsheet className="h-4 w-4" />{tx('From Excel')}</Button>
    </Can>
  );

  return (
    <div className="space-y-8 pb-20">
      <PageHead title={tx('Old rentals')} text={tx('Your rentals from the years before CarHub. Only your agency can see them.')}>{!!head?.all && buttons}</PageHead>

      {isLoading ? (
        <Card><SkeletonRows rows={6} /></Card>
      ) : isError ? (
        <Card className="py-14 text-center"><p className="font-medium text-foreground">{tx('Connection problem')}</p><Button variant="outline" className="mt-4" onClick={() => refetch()}>{tx('Try again')}</Button></Card>
      ) : !head?.all ? (
        <EmptyState icon={History} title={tx('Bring your old contracts')} description={tx('Then you know each client who comes back: when, which car, how much. Use your Excel file, or copy the paper contracts one by one.')} action={<div className="flex flex-wrap justify-center gap-2">{buttons}</div>} />
      ) : (
        <>
          <Figures label={tx('Old rentals')} items={[{ label: tx('Old rentals'), value: format.number(head.all) }, { label: tx('Clients'), value: format.number(head.clients) }, { label: tx('Years'), value: <bdi dir="ltr" className="whitespace-nowrap max-sm:text-base">{years}</bdi> }]} />
          <div className="relative">
            <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-text-faint" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label={tx('Search')} placeholder={tx('Name, phone, car or contract number')} className="h-12 w-full rounded-2xl border border-hairline bg-surface ps-11 pe-4 text-sm text-foreground outline-none placeholder:text-text-faint focus:border-primary" />
          </div>
          <Card className="overflow-hidden p-0">
            {items.length ? <ul className="divide-y divide-hairline">{items.map((r) => <OldRentalRow key={r.id} rental={r} onChanged={() => refetch()} />)}</ul> : <p className="px-5 py-12 text-center text-sm text-text-muted">{tx('Nothing found. Try another word.')}</p>}
            {hasNextPage && <div className="border-t border-hairline p-4 text-center"><Button variant="outline" isLoading={isFetchingNextPage} onClick={() => fetchNextPage()}>{tx('Show more')} ({format.number(head.total - items.length)})</Button></div>}
          </Card>
        </>
      )}

      <ImportModal kind="rentals" isOpen={excel} onClose={() => setExcel(false)} onDone={() => refetch()} />
      <OldRentalForm isOpen={paper} onClose={() => setPaper(false)} onSaved={() => refetch()} />
    </div>
  );
}
