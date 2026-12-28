"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Globe } from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { fill } from '@/lib/site';
import { useTx } from '@/i18n/tx';

/** On the first page: somebody asked for a car on the website and waits for an answer. `first`: the number that came with the page, so nothing is asked again. */
export function WebRequestsNotice({ first = null }: { first?: number | null }) {
  const { can } = useAuth();
  const tx = useTx();
  const [waiting, setWaiting] = useState(first ?? 0);
  const allowed = can('booking.view');
  useEffect(() => {
    if (!allowed || first !== null) return;
    let live = true;
    api
      .get<{ waiting: number }>('/web-requests/count')
      .then(({ data }) => live && setWaiting(data.waiting ?? 0))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [allowed, first]);
  if (!waiting) return null;
  return (
    <Link href="/dashboard/requests" className="flex items-center gap-3 rounded-2xl bg-primary px-4 py-3 text-sm text-primary-foreground transition-colors hover:bg-primary/90 sm:gap-4 sm:px-5 sm:py-4 sm:text-base">
      <Globe className="h-6 w-6 shrink-0" />
      <span className="flex-1 font-semibold">{waiting === 1 ? tx('1 person asked for a car on your website') : fill(tx('{n} people asked for a car on your website'), { n: waiting })}</span>
      <span className="flex items-center gap-2 text-sm font-semibold"><span className="max-sm:sr-only">{tx('Answer')}</span><ArrowRight className="h-4 w-4 rtl:rotate-180" /></span>
    </Link>
  );
}
