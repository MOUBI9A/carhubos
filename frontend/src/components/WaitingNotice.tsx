"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Clock } from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { fill } from '@/lib/site';
import { useTx } from '@/i18n/tx';

/** On the first page: a car became free for somebody on the waiting list. `first`: the number that came with the page, so nothing is asked again. */
export function WaitingNotice({ first = null }: { first?: number | null }) {
  const { can } = useAuth();
  const tx = useTx();
  const [count, setCount] = useState(first ?? 0);
  const allowed = can('customer.view');
  useEffect(() => {
    if (!allowed || first !== null) return;
    let live = true;
    api
      .get<{ count: number }>('/refusal-logs/ready')
      .then(({ data }) => live && setCount(data.count ?? 0))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [allowed, first]);
  if (!count) return null;
  return (
    <Link href="/dashboard/waitlist" className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface px-4 py-3 text-sm text-foreground transition-colors hover:border-primary/50 sm:gap-4 sm:px-5 sm:py-4 sm:text-base">
      <Clock className="h-6 w-6 shrink-0 text-success" />
      <span className="flex-1 font-semibold">{count === 1 ? tx('1 waiting client can have a car now') : fill(tx('{n} waiting clients can have a car now'), { n: count })}</span>
      <span className="flex items-center gap-2 text-sm font-semibold text-primary"><span className="max-sm:sr-only">{tx('See all')}</span><ArrowRight className="h-4 w-4 rtl:rotate-180" /></span>
    </Link>
  );
}
