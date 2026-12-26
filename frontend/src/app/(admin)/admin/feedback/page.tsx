"use client";

import { useEffect, useState } from 'react';
import { Check, MessageSquareText } from 'lucide-react';
import { PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { useDates } from '@/lib/useDates';
import { ROLE, word } from '@/lib/words';

interface Row {
  id: string;
  text: string;
  page: string;
  role: string | null;
  demo: boolean;
  readAt: string | null;
  createdAt: string;
  agency: { id: string; name: string } | null;
  from: { id: string; name: string; email: string } | null;
}

/** What people in the agencies wrote with "Tell us what is hard". The newest first. */
export default function AdminFeedback() {
  const tx = useTx();
  const dates = useDates();
  const { showToast } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    api.get<{ items: Row[] }>('/saas-admin/feedback').then((r) => setRows(r.data.items), () => showToast('danger', tx('Connection problem'), tx('Please try again.')));
  }, [showToast, tx]);

  const read = async (row: Row) => {
    setRows((old) => old?.map((r) => (r.id === row.id ? { ...r, readAt: new Date().toISOString() } : r)) ?? old);
    await api.post(`/saas-admin/feedback/${row.id}/read`).catch(() => undefined);
  };

  return (
    <div className="space-y-6">
      <PageHead title={tx('Messages from agencies')} text={tx('What people wrote with the button "Tell us what is hard". Answer them by email.')} />
      {!rows ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState icon={MessageSquareText} title={tx('No message yet')} description={tx('When somebody writes, the message is here and on your bell.')} />
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Card className={r.readAt ? 'p-5' : 'border-primary/50 p-5'}>
                <p dir="auto" className="whitespace-pre-wrap text-base text-foreground">{r.text}</p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-hairline pt-3 text-sm text-text-muted">
                  <p className="min-w-0">
                    <span dir="auto" className="font-medium text-foreground">{r.demo ? tx('A visitor of the demo') : r.from?.name ?? tx('Somebody')}</span>
                    {r.role && !r.demo && <>, {tx(word(ROLE, r.role))}</>}
                    {r.agency && !r.demo && <>, <span dir="auto">{r.agency.name}</span></>}
                    <span className="block">
                      {dates.medium(r.createdAt)}, <span dir="ltr">{r.page}</span>
                      {r.from?.email && <>, <a href={`mailto:${r.from.email}`} className="font-medium text-primary hover:underline" dir="ltr">{r.from.email}</a></>}
                    </span>
                  </p>
                  {r.readAt ? (
                    <span className="flex items-center gap-1.5 text-success"><Check className="h-4 w-4" />{tx('Read')}</span>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => read(r)}><Check className="h-4 w-4" />{tx('I read it')}</Button>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
