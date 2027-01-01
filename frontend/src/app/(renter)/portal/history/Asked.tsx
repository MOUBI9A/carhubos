"use client";

import { useCallback, useEffect, useState } from 'react';
import { Phone } from 'lucide-react';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { useFormatter } from '@/i18n/format';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { telLink } from '@/lib/site';
import { CancelRequest } from './CancelRequest';
import { useDates } from '@/lib/useDates';

type Request = { id: string; status: 'NEW' | 'ACCEPTED' | 'DECLINED'; startDate: string; endDate: string; price: number; car: { brand: string; model: string; year: number; imageUrl: string | null }; agency: { name: string; businessPhone: string | null; isDemo?: boolean } };

/** Cars asked from agencies that do not know the client yet. When the agency says yes, it becomes a rental below. */
export function Asked() {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const [rows, setRows] = useState<Request[]>([]);
  const load = useCallback(() => {
    api.get<Request[]>('/portal/requests').then((r) => setRows(r.data), () => {});
  }, []);
  useEffect(load, [load]);
  if (!rows.length) return null;
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-foreground">{tx('Waiting for a call')}</h2>
      <ul className="divide-y divide-hairline rounded-2xl border border-hairline bg-surface">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:p-5">
            <CarPhoto src={r.car.imageUrl} alt="" className="w-24 shrink-0" rounded="rounded-lg" />
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-semibold text-foreground">{r.car.brand} {r.car.model} <span className="font-normal text-text-muted">{r.car.year}</span></p>
              <p className="text-sm text-text-muted">{dates.medium(r.startDate)} – {dates.medium(r.endDate)}, {format.number(Number(r.price))} {tx('MAD')}</p>
              <p className={r.status === 'DECLINED' ? 'mt-1 text-sm font-medium text-danger' : 'mt-1 text-sm font-medium text-warning'}>
                {r.agency.isDemo && r.status === 'NEW' ? tx('This is an example agency: nobody will call you.') : <>{r.agency.name}: {tx(r.status === 'DECLINED' ? 'this car is not possible on these days' : 'they call you to confirm')}</>}
              </p>
            </div>
            {r.agency.businessPhone && <a href={telLink(r.agency.businessPhone)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:border-primary"><Phone className="h-4 w-4" />{tx('Call the agency')}</a>}
            {r.status === 'NEW' && <CancelRequest path={`/portal/requests/${r.id}/cancel`} onDone={load} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
