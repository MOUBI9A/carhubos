"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, MessageCircle } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { fill } from '@/lib/site';

/** On the first page: WhatsApp messages of today that nobody sent yet. `first`: the number that came with the page, so nothing is asked again. */
export function MessagesNotice({ first = null }: { first?: number | null }) {
  const { can } = useAuth();
  const tx = useTx();
  const [count, setCount] = useState(first ?? 0);
  const allowed = can('booking.manage');
  useEffect(() => {
    if (!allowed || first !== null) return;
    let live = true;
    api.get<{ count: number }>('/client-messages/count').then(({ data }) => live && setCount(data.count ?? 0)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [allowed, first]);
  if (!count) return null;
  return (
    <Link href="/dashboard/messages" className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface px-4 py-3 text-sm text-foreground transition-colors hover:border-primary/50 sm:gap-4 sm:px-5 sm:py-4 sm:text-base">
      <MessageCircle className="h-6 w-6 shrink-0 text-success" />
      <span className="flex-1 font-semibold">{count === 1 ? tx('1 WhatsApp message is ready for a client') : fill(tx('{n} WhatsApp messages are ready for clients'), { n: count })}</span>
      <span className="flex items-center gap-2 text-sm font-semibold text-primary"><span className="max-sm:sr-only">{tx('See all')}</span><ArrowRight className="h-4 w-4 rtl:rotate-180" /></span>
    </Link>
  );
}
