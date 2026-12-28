"use client";

import { useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { countries } from '@/lib/countries';
import { hasIdNumber } from '@/lib/id-number';
import { countryCode } from '@/lib/mrz';
import { ReadIdButton } from '@/components/ReadIdButton';
import { fill } from '@/lib/site';
import { todayIso } from '@/components/booking/availability';
import type { Customer } from './types';

const EMPTY = { firstName: '', lastName: '', phone: '', email: '', identityType: 'CIN', identityNumber: '', nationality: 'MA', licenceNumber: '', address: '', birthDate: '' };
type Form = typeof EMPTY;
const field = 'mt-1 h-12 w-full rounded-xl border border-border bg-surface px-4 text-base text-foreground outline-none placeholder:text-text-faint focus:border-primary sm:text-sm';

/** One form for a new client and for a client who changes. Only the name, the phone and the ID number are needed. */
export function ClientForm({ isOpen, onClose, client, onSaved }: { isOpen: boolean; onClose: () => void; client?: Customer; onSaved: (saved: Customer) => void }) {
  const tx = useTx();
  const locale = useLocale();
  const { showToast } = useToast();
  const [form, setForm] = useState<Form>(EMPTY);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [yes, setYes] = useState(false);
  const places = useMemo(() => (isOpen ? countries(locale) : []), [isOpen, locale]);

  useEffect(() => {
    if (!isOpen) return;
    setProblem('');
    setYes(client?.offersOk === true);
    setForm(
      client
        ? { ...EMPTY, firstName: client.firstName, lastName: client.lastName, phone: client.phone, email: client.email ?? '', identityType: client.identityType, identityNumber: hasIdNumber(client) ? client.identityNumber : '', nationality: client.nationality || 'MA', licenceNumber: client.licenceNumber ?? '', address: client.address ?? '', birthDate: client.birthDate?.slice(0, 10) ?? '' }
        : EMPTY,
    );
  }, [isOpen, client]);

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setProblem('');
    setForm((f) => ({ ...f, [key]: e.target.value }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()])) as Form;
    // A client from Excel or from the website can wait for the ID number; a new one is written with it.
    if (!v.firstName || !v.lastName || !v.phone || (!client && !v.identityNumber)) {
      setProblem(tx(client ? 'Write the name and the phone.' : 'Write the name, the phone and the ID number.'));
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      const { identityType, identityNumber, email, licenceNumber, address, birthDate, ...rest } = v;
      const data = { ...rest, email: email || null, licenceNumber: licenceNumber || null, address: address || null, birthDate: birthDate || null, ...(identityNumber ? { identityType, identityNumber: identityNumber.toUpperCase() } : {}) };
      const saved = client ? await api.patch<Customer>(`/customers/${client.id}`, data) : await api.post<Customer>('/customers', data);
      // Wishes and offers: only when the team asked and the client said yes.
      if (yes && saved.data.offersOk !== true) await api.put(`/care/clients/${saved.data.id}/offers`, { ok: true }).catch(() => undefined);
      showToast('success', client ? 'The client is changed' : 'Client saved', `${v.firstName} ${v.lastName}`);
      onSaved(saved.data);
      onClose();
    } catch (err) {
      const said = [(err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message].flat().join(' ');
      const twin = said.match(/already belongs to (.+)$/)?.[1];
      setProblem(twin ? fill(tx('This ID number already belongs to {name}.'), { name: twin }) : /email/i.test(said) ? tx('Check the email address.') : /plan|limit/i.test(said) ? tx('Your plan has reached its limit.') : tx('The client was not saved. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  const text = (key: keyof Form, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block text-sm text-text-muted">
      {tx(label)}
      <input value={form[key]} onChange={set(key)} autoComplete="off" maxLength={120} className={field} {...more} />
    </label>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={tx(client ? 'Change the client' : 'New client')} description={tx('Name, phone and ID number are enough. The rest is for the contract.')}>
      <form onSubmit={save} noValidate className="space-y-6">
        {!client && (
          <ReadIdButton
            onNumber={(identityNumber) => setForm((f) => ({ ...f, identityNumber }))}
            onName={(firstName, lastName) => setForm((f) => ({ ...f, firstName: firstName || f.firstName, lastName: lastName || f.lastName }))}
            onRead={(doc) => {
              setProblem('');
              setForm((f) => ({ ...f, identityType: doc.kind, identityNumber: doc.number, nationality: countryCode(doc.nationality) ?? f.nationality, birthDate: doc.birth ?? f.birthDate }));
            }}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {text('firstName', 'First name', { placeholder: 'Ahmed' })}
          {text('lastName', 'Last name', { placeholder: 'Benali' })}
          {text('phone', 'Phone', { type: 'tel', dir: 'ltr', placeholder: '06 12 34 56 78', maxLength: 30 })}
          <div className="grid grid-cols-[10.5rem_minmax(0,1fr)] gap-2">
            <label className="block text-sm text-text-muted">
              {tx('Identity document')}
              <select value={form.identityType} onChange={set('identityType')} className={`${field} px-3`}>
                <option value="CIN">{tx('ID card')}</option>
                <option value="PASSPORT">{tx('Passport')}</option>
              </select>
            </label>
            {text('identityNumber', 'Its number', { dir: 'ltr', autoCapitalize: 'characters', placeholder: 'AB123456', maxLength: 40 })}
          </div>
        </div>
        <div className="grid gap-4 border-t border-hairline pt-5 sm:grid-cols-2">
          {text('licenceNumber', 'Driving licence number', { dir: 'ltr', placeholder: '12/345678', maxLength: 40 })}
          <label className="block text-sm text-text-muted">
            {tx('Nationality')}
            <select value={form.nationality} onChange={set('nationality')} className={`${field} px-3`}>
              {!places.some((p) => p.code === form.nationality) && <option value={form.nationality}>{form.nationality}</option>}
              {places.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
            </select>
          </label>
          {text('address', 'Address of the client', { maxLength: 200 })}
          {text('email', 'Email', { type: 'email', dir: 'ltr', maxLength: 160 })}
          {text('birthDate', 'Date of birth', { type: 'date', min: '1920-01-01', max: todayIso() })}
        </div>
        <label className={`flex items-start gap-3 rounded-xl border border-border px-4 py-3 ${client?.offersOk === true ? 'opacity-60' : 'cursor-pointer'}`}>
          <input type="checkbox" checked={yes} disabled={client?.offersOk === true} onChange={(e) => setYes(e.target.checked)} className="mt-0.5 h-5 w-5 accent-primary" />
          <span><span className="block font-medium text-foreground">{tx('The client said yes to wishes and offers')}</span><span className="block text-sm text-text-muted">{tx('Ask first. The client can stop at any time.')}</span></span>
        </label>
        {problem && <p role="alert" className="text-sm font-medium text-danger">{problem}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{tx('Cancel')}</Button>
          <Button type="submit" isLoading={busy}>{tx('Save the client')}</Button>
        </div>
      </form>
    </Modal>
  );
}
