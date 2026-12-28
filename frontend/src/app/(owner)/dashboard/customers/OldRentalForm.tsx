"use client";

import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, FileCheck2 } from 'lucide-react';
import { todayIso } from '@/components/booking/availability';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { hasIdNumber } from '@/lib/id-number';
import { photoForm, shrinkPhoto } from '@/lib/photo';
import { fullName } from './types';

const PERSON = { name: '', phone: '', identityNumber: '' };
const RENTAL = { car: '', from: '', to: '', price: '', contractNumber: '' };
type Form = typeof PERSON & typeof RENTAL;
const EMPTY: Form = { ...PERSON, ...RENTAL };
const field = 'mt-1 h-12 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none placeholder:text-text-faint focus:border-primary sm:text-sm';

/**
 * One old paper contract. On the page of a client the name is known already. On the page "Old rentals"
 * the window stays open after each one, because the paper contracts come in a pile.
 */
export function OldRentalForm({ isOpen, onClose, client, onSaved }: { isOpen: boolean; onClose: () => void; client?: { id: string; firstName: string; lastName: string }; onSaved: () => void }) {
  const tx = useTx();
  const [form, setForm] = useState<Form>(EMPTY);
  const [photo, setPhoto] = useState<File | null>(null);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(0);
  const first = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setForm(EMPTY);
    setPhoto(null);
    setProblem('');
    setSaid('');
    setSaved(0);
  }, [isOpen]);

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setProblem('');
    setForm((f) => ({ ...f, [key]: e.target.value }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()])) as Form;
    const price = Number(v.price.replace(/\s/g, '').replace(',', '.'));
    const wrong = !client && !v.name ? 'Write the name of the client.'
      : !client && v.phone.replace(/\D/g, '').length < 8 && !hasIdNumber(v) ? 'Write the phone or the ID number of the client.'
      : !v.car ? 'Write which car it was.'
      : !v.from ? 'Write the day the car left.'
      : v.from > todayIso() ? 'This day is in the future.'
      : v.to && v.to < v.from ? 'The car came back before it left.'
      : v.price && !(price >= 0) ? 'Write the price with numbers only.'
      : '';
    if (wrong) return setProblem(tx(wrong));
    setBusy(true);
    setProblem('');
    setSaid('');
    try {
      const rental = { car: v.car, from: v.from, ...(v.to ? { to: v.to } : {}), ...(v.price ? { price: Math.round(price * 100) / 100 } : {}), ...(v.contractNumber ? { contractNumber: v.contractNumber } : {}) };
      const [firstName, ...rest] = v.name.split(/\s+/);
      const id = v.identityNumber.replace(/\s/g, '').toUpperCase();
      const { data } = client
        ? await api.post<{ id: string; known?: number }>(`/customers/${client.id}/old-rentals`, rental)
        : await api.post<{ id: string; known?: number }>('/old-rentals', { ...rental, firstName, lastName: rest.join(' ') || '-', ...(v.phone ? { phone: v.phone } : {}), ...(id ? { identityNumber: id, identityType: /^[A-Z]{1,2}\d{3,7}$/.test(id) ? 'CIN' : 'PASSPORT' } : {}) });
      let noPhoto = false;
      if (photo) {
        // The rental is saved: a photo that does not go through must not make the person type it all again.
        await (async () => api.post(`/old-rentals/${data.id}/paper`, photoForm(photo.type === 'application/pdf' ? photo : await shrinkPhoto(photo))))().catch(() => (noPhoto = true));
      }
      onSaved();
      if (client && !noPhoto) return onClose();
      setSaved((n) => n + (data.known ? 0 : 1));
      setSaid(tx(noPhoto ? 'The rental is saved, but not the photo. Add the photo from the list.' : data.known ? 'This rental was already in your list.' : 'Saved. You can write the next one.'));
      setForm(EMPTY);
      setPhoto(null);
      // Back to the top, where the green line is and where the next contract starts.
      top.current?.scrollIntoView({ block: 'start' });
      first.current?.focus({ preventScroll: true });
    } catch {
      setProblem(tx('Not saved. Check your internet and press again.'));
    } finally {
      setBusy(false);
    }
  };

  const text = (key: keyof Form, label: string, more: React.InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> } = {}) => (
    <label className="block text-sm text-text-muted">
      {tx(label)}
      <input value={form[key]} onChange={set(key)} autoComplete="off" maxLength={80} className={field} {...more} />
    </label>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={tx('An old rental')} description={client ? fullName(client) : tx('Copy it from the paper contract. A new client is added too.')}>
      <form ref={top} onSubmit={save} noValidate className="scroll-mt-28 space-y-5">
        {said && <p role="status" className="flex items-center gap-2.5 rounded-xl bg-success/10 px-4 py-3 text-sm font-medium text-foreground"><CheckCircle2 className="h-5 w-5 shrink-0 text-success" />{said}{saved > 1 && ` (${saved})`}</p>}
        {!client && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">{text('name', 'First and last name', { ref: first, placeholder: 'Ahmed Benali' })}</div>
            {text('phone', 'Phone', { type: 'tel', dir: 'ltr', maxLength: 30, placeholder: '06 12 34 56 78' })}
            {text('identityNumber', 'ID card or passport number', { dir: 'ltr', autoCapitalize: 'characters', maxLength: 40, placeholder: 'AB123456' })}
          </div>
        )}
        <div className={client ? 'grid grid-cols-2 gap-4' : 'grid grid-cols-2 gap-4 border-t border-hairline pt-5'}>
          <div className="col-span-2">{text('car', 'Car', { placeholder: 'Dacia Logan 12345-A-6' })}</div>
          {text('from', 'The car left on', { type: 'date', min: '1970-01-01', max: todayIso() })}
          {text('to', 'The car came back on', { type: 'date', min: form.from || '1970-01-01' })}
          {text('price', 'Total price (MAD)', { inputMode: 'decimal', dir: 'ltr', maxLength: 12, placeholder: '1200' })}
          {text('contractNumber', 'Contract number', { dir: 'ltr', maxLength: 40 })}
        </div>
        <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border px-4 text-sm font-medium text-foreground focus-within:border-primary hover:border-primary">
          {photo ? <FileCheck2 className="h-5 w-5 shrink-0 text-success" /> : <Camera className="h-5 w-5 shrink-0 text-primary" />}
          <span className="min-w-0 truncate">{photo ? photo.name : tx('Photo of the old contract (if you want)')}</span>
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { setPhoto(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        </label>
        {problem && <p role="alert" className="text-sm font-medium text-danger">{problem}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{tx(saved ? 'I am done' : 'Cancel')}</Button>
          <Button type="submit" isLoading={busy}>{tx('Save')}</Button>
        </div>
      </form>
    </Modal>
  );
}
