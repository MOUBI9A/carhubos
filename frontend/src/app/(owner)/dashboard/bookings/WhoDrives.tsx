"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Camera, Pencil } from 'lucide-react';
import { Can } from '@/components/Can';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import type { Booking } from './types';

type Papers = { licenceNumber: string | null; address: string | null; secondDriver: string | null; secondLicence: string | null };
const field = 'mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3 text-base text-foreground outline-none focus:border-primary sm:text-sm';

/** The licence, the address and the second driver. They are printed on the contract; empty ones stay a line to fill in by hand. */
export function WhoDrives({ booking, onSaved, onEditing }: { booking: Booking; onSaved: (part: Partial<Booking>) => void; onEditing: (open: boolean) => void }) {
  const tx = useTx();
  const { showToast } = useToast();
  const { customer } = booking;
  const two = !!booking.secondDriver || !!booking.extras?.some((e) => e.kind === 'SECOND_DRIVER');
  const now = {
    licenceNumber: customer.licenceNumber ?? '',
    address: customer.address ?? '',
    secondDriver: booking.secondDriver ?? '',
    secondLicence: booking.secondLicence ?? '',
  };
  const [form, setForm] = useState<typeof now | null>(null);
  const writing = !!form;
  useEffect(() => {
    onEditing(writing);
    // This part can be folded in the middle of the writing: then nothing is being written any more.
    return () => onEditing(false);
  }, [writing, onEditing]);
  const [busy, setBusy] = useState(false);

  const words: [keyof typeof now, string, string][] = [
    ['licenceNumber', 'Driving licence number', '12/345678'],
    ['address', 'Address of the client', ''],
    ...(two ? ([['secondDriver', 'Name of the second driver', ''], ['secondLicence', 'Driving licence of the second driver', '12/345678']] as [keyof typeof now, string, string][]) : []),
  ];
  const known = words.filter(([key]) => now[key]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    try {
      const sent = Object.fromEntries(words.map(([key]) => [key, form[key].trim()]));
      const { data } = await api.patch<Papers>(`/contracts/booking/${booking.id}/who-drives`, sent);
      onSaved({ customer: { ...customer, licenceNumber: data.licenceNumber, address: data.address }, secondDriver: data.secondDriver, secondLicence: data.secondLicence });
      setForm(null);
      showToast('success', 'Details saved', 'It is on the contract now.');
    } catch {
      showToast('danger', 'Not saved', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  if (form) {
    return (
      <form onSubmit={save} className="space-y-3 rounded-xl bg-surface-raised p-4">
        {words.map(([key, label, example], i) => (
          <label key={key} className="block text-sm text-text-muted">
            {tx(label)}
            <input autoFocus={i === 0} value={form[key]} placeholder={example} maxLength={key === 'address' ? 200 : key === 'secondDriver' ? 120 : 40} autoComplete="off" onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={field} />
          </label>
        ))}
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" onClick={() => setForm(null)}>{tx('Back')}</Button>
          <Button type="submit" isLoading={busy}>{tx('Save')}</Button>
        </div>
      </form>
    );
  }

  return (
    <div className="text-sm">
      {known.length > 0 && (
        <dl className="space-y-1">
          {known.map(([key, label]) => (
            <div key={key} className="flex justify-between gap-4">
              <dt className="text-text-muted">{tx(label)}</dt>
              <dd dir="auto" className="min-w-0 break-words text-end text-foreground">{now[key]}</dd>
            </div>
          ))}
        </dl>
      )}
      <button type="button" onClick={() => setForm(now)} className="flex min-h-10 items-center gap-1.5 text-start font-semibold text-primary hover:underline">
        <Pencil className="h-4 w-4 shrink-0" />
        {tx(known.length === words.length ? 'Change' : two ? 'Add the driving licences and the address' : 'Add the driving licence and the address')}
      </button>
      <Can right="customer.manage">
        <Link href={`/dashboard/customers/${customer.id}#papers`} className="flex min-h-10 items-center gap-1.5 font-semibold text-primary hover:underline">
          <Camera className="h-4 w-4 shrink-0" />
          {tx('Photos of the licence and the ID card')}
        </Link>
      </Can>
    </div>
  );
}
