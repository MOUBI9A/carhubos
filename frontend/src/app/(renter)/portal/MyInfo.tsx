"use client";

import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ReadIdButton } from '@/components/ReadIdButton';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { justExplained } from '@/lib/demo';
import { todayInMorocco } from '@/lib/site';

type Info = { phone: string; identityType: string; identityNumber: string | null; licenceNumber: string | null; birthDate?: string | null };
const field = 'mt-1.5 h-12 w-full min-w-0 rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

/** Phone and paper numbers, written one time. With them, asking for a car is one button. */
export function MyInfo() {
  const tx = useTx();
  const [info, setInfo] = useState<Info | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    api.get<Info>('/portal/profile').then((r) => setInfo(r.data), () => {});
  }, []);
  if (!info) return null;
  const full = !!info.phone && !!info.identityNumber && !!info.licenceNumber;
  return (
    <section aria-label={tx('My information')} className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-hairline bg-surface p-5">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="flex items-center gap-2 font-semibold text-foreground">{full && <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />}{tx(full ? 'My information is ready' : 'Rent faster')}</h2>
        <p className="mt-0.5 text-sm text-text-muted">{tx(full ? 'An agency gets it only when it says yes to your request.' : 'Write your ID and driving licence numbers one time. You will not write them again.')}</p>
      </div>
      <Button variant={full ? 'outline' : 'primary'} onClick={() => setOpen(true)}>{tx(full ? 'Change' : 'Write my information')}</Button>
      {open && <InfoForm first={info} onClose={() => setOpen(false)} onSaved={(i) => { setInfo(i); setOpen(false); }} />}
    </section>
  );
}

function InfoForm({ first, onClose, onSaved }: { first: Info; onClose: () => void; onSaved: (i: Info) => void }) {
  const tx = useTx();
  const [form, setForm] = useState({ phone: first.phone, identityType: first.identityType, identityNumber: first.identityNumber ?? '', licenceNumber: first.licenceNumber ?? '', birthDate: first.birthDate ?? '' });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setProblem('');
    setForm((f) => ({ ...f, [key]: e.target.value }));
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.phone.replace(/\D/g, '').length < 8) return setProblem('Write a phone number the agency can call.');
    setBusy(true);
    try {
      const { data } = await api.put<Info>('/portal/profile', { ...form, phone: form.phone.trim() });
      onSaved(data);
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (!justExplained()) setProblem(status === 400 ? 'Write only the letters and numbers of the card.' : 'Connection problem. Check your internet and try again.');
      setBusy(false);
    }
  };
  return (
    <Modal isOpen onClose={onClose} title={tx('My information')} description={tx('An agency gets it only when it says yes to your request.')}>
      <form onSubmit={save} noValidate className="space-y-5">
        <ReadIdButton onNumber={(identityNumber) => setForm((f) => ({ ...f, identityNumber }))} onRead={(doc) => setForm((f) => ({ ...f, identityType: doc.kind, identityNumber: doc.number, birthDate: doc.birth ?? f.birthDate }))} />
        <label className="block text-sm text-text-muted">{tx('Your phone')}<input value={form.phone} onChange={set('phone')} type="tel" autoComplete="tel" dir="ltr" maxLength={24} placeholder="06 12 34 56 78" className={`${field} rtl:text-right`} /></label>
        <div className="grid grid-cols-[10.5rem_minmax(0,1fr)] gap-2">
          <label className="block text-sm text-text-muted">
            {tx('Identity document')}
            <select value={form.identityType} onChange={set('identityType')} className={`${field} px-3`}>
              <option value="CIN">{tx('ID card')}</option>
              <option value="PASSPORT">{tx('Passport')}</option>
            </select>
          </label>
          <label className="block text-sm text-text-muted">{tx('Its number')}<input value={form.identityNumber} onChange={set('identityNumber')} autoComplete="off" autoCapitalize="characters" dir="ltr" maxLength={30} placeholder="AB123456" className={field} /></label>
        </div>
        <label className="block text-sm text-text-muted">{tx('Driving licence number')}<input value={form.licenceNumber} onChange={set('licenceNumber')} autoComplete="off" dir="ltr" maxLength={30} placeholder="12/345678" className={field} /></label>
        <label className="block text-sm text-text-muted">{tx('Date of birth')} ({tx('not required')})<input value={form.birthDate} onChange={set('birthDate')} type="date" min="1920-01-01" max={todayInMorocco()} autoComplete="bday" className={field} /></label>
        {problem && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{tx(problem)}</p>}
        <Button type="submit" size="lg" className="w-full" isLoading={busy}>{tx('Save')}</Button>
      </form>
    </Modal>
  );
}
