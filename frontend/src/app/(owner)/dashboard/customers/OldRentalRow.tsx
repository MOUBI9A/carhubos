"use client";

import { useState } from 'react';
import Link from 'next/link';
import { FileText, Loader2, Trash2 } from 'lucide-react';
import { Can } from '@/components/Can';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { count } from '@/lib/numbers';
import { photoForm, shrinkPhoto } from '@/lib/photo';
import { useDates } from '@/lib/useDates';
import { fullName, type OldRental } from './types';

/** One rental from before CarHub. A press shows the paper, or takes the photo that is missing. */
export function OldRentalRow({ rental, onChanged }: { rental: OldRental; onChanged: () => void }) {
  const tx = useTx();
  const dates = useDates();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const days = rental.endDate ? dates.range(rental.startDate, rental.endDate) : dates.full(rental.startDate);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch {
      showToast('danger', 'It did not work', 'Check your internet and try again.');
    } finally {
      setBusy(false);
    }
  };
  const show = () => {
    setSure(false);
    setUrl('');
    setOpen(true);
    if (rental.hasPaper) void run(async () => setUrl((await api.get<{ url: string }>(`/old-rentals/${rental.id}/paper`)).data.url));
  };
  const addPhoto = (file?: File) => file && run(async () => {
    await api.post(`/old-rentals/${rental.id}/paper`, photoForm(file.type === 'application/pdf' ? file : await shrinkPhoto(file)));
    showToast('success', 'Photo saved', rental.car);
    setOpen(false);
    onChanged();
  });
  const remove = () => run(async () => {
    await api.delete(`/old-rentals/${rental.id}`);
    setOpen(false);
    onChanged();
  });

  return (
    <li>
      <button type="button" onClick={show} className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-start transition-colors hover:bg-surface-raised sm:px-5">
        <span className="min-w-0">
          {rental.customer && <span className="block truncate font-medium text-foreground"><bdi>{fullName(rental.customer)}</bdi></span>}
          <span className={rental.customer ? 'block truncate text-sm text-text-muted' : 'block truncate text-sm font-medium text-foreground'}><bdi>{rental.car}</bdi></span>
          <span className="block text-sm text-text-muted">{days}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 text-sm">
          {rental.price !== null && <span className="tabular text-foreground">{count(Number(rental.price))} <span className="text-xs text-text-muted">{tx('MAD')}</span></span>}
          {rental.hasPaper && <span className="flex items-center gap-1 text-text-muted"><FileText className="h-4 w-4" />{tx('Contract')}</span>}
        </span>
      </button>

      <Modal isOpen={open} onClose={() => setOpen(false)} title={rental.customer ? fullName(rental.customer) : rental.car} description={rental.customer ? `${rental.car}, ${days}` : days}>
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div><dt className="text-text-muted">{tx('Total price (MAD)')}</dt><dd className="mt-0.5 font-medium tabular text-foreground">{rental.price !== null ? count(Number(rental.price)) : '–'}</dd></div>
            <div><dt className="text-text-muted">{tx('Contract number')}</dt><dd className="mt-0.5 font-medium text-foreground"><bdi>{rental.contractNumber || '–'}</bdi></dd></div>
            {rental.note && <div className="col-span-2"><dt className="text-text-muted">{tx('Note')}</dt><dd className="mt-0.5 text-foreground"><bdi>{rental.note}</bdi></dd></div>}
          </dl>
          {rental.hasPaper && (url ? (
            /\.pdf(\?|$)/.test(url)
              ? <a href={url} target="_blank" rel="noopener noreferrer" className="flex min-h-24 items-center justify-center gap-3 rounded-2xl border border-hairline font-semibold text-primary"><FileText className="h-5 w-5" />{tx('Open the PDF')}</a>
              : <img src={url} alt={tx('Photo of the old contract')} className="mx-auto max-h-[50dvh] w-full rounded-2xl bg-surface-raised object-contain" />
          ) : <div className="flex h-40 items-center justify-center rounded-2xl bg-surface-raised"><Loader2 className="h-6 w-6 animate-spin text-text-muted" /></div>)}
          {sure ? (
            <div className="rounded-2xl bg-danger/10 p-4">
              <p className="text-sm text-foreground">{tx('Delete this old rental? This cannot be undone. The client stays.')}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setSure(false)}>{tx('No, go back')}</Button>
                <Button variant="danger" isLoading={busy} onClick={remove}>{tx('Yes, delete it')}</Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {rental.customer && <Link href={`/dashboard/customers/${rental.customer.id}`} className="col-span-2 inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-foreground/5">{tx('Open the client')}</Link>}
              <Can right="customer.manage">
                <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-border px-4 text-center text-sm font-semibold text-foreground focus-within:border-primary hover:bg-foreground/5">
                  {tx(rental.hasPaper ? 'Take it again' : 'Add a photo')}
                  <input type="file" accept="image/*,application/pdf" className="sr-only" disabled={busy} onChange={(e) => { void addPhoto(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                <Button variant="ghost" className="text-danger hover:text-danger" onClick={() => setSure(true)}><Trash2 className="h-4 w-4" />{tx('Delete')}</Button>
              </Can>
            </div>
          )}
        </div>
      </Modal>
    </li>
  );
}
