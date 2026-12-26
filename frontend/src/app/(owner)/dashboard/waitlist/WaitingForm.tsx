"use client";

import React, { useState } from 'react';
import api from '@/lib/api';
import { addDays, todayIso } from '@/components/booking/availability';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/lib/contexts/ToastContext';
import { CAR_KIND, word } from '@/lib/words';
import { useTx } from '@/i18n/tx';

const input = 'mt-1.5 h-12 w-full rounded-xl border border-border bg-surface px-4 text-foreground outline-none transition-colors focus:border-primary';
const KINDS = ['ANY', 'ECONOMY', 'COMPACT', 'SUV', 'VAN', 'LUXURY'];

/** Who wants a car, which kind, and the days. CarHub looks every time if a car is free. */
export function WaitingForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const tx = useTx();
  const { showToast } = useToast();
  const [form, setForm] = useState({ customerName: '', customerPhone: '', requestedCarType: 'ANY', from: todayIso(), to: addDays(todayIso(), 3) });
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { from, to, ...rest } = form;
      await api.post('/refusal-logs', { ...rest, customerName: rest.customerName.trim(), customerPhone: rest.customerPhone.trim(), requestedStartDate: from, requestedEndDate: to });
      showToast('success', tx('Client added'), tx('CarHub tells you when a car is free.'));
      onSaved();
    } catch {
      showToast('danger', tx('Not saved'), tx('Check the details and try again.'));
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={tx('Add a waiting client')} description={tx('So you can call when a car is free')}>
      <form onSubmit={save} className="space-y-5">
        <label className="block text-sm font-medium text-foreground">{tx('Client name')}<input required maxLength={120} autoComplete="off" value={form.customerName} onChange={set('customerName')} className={input} /></label>
        <label className="block text-sm font-medium text-foreground">{tx('Phone')}<input required type="tel" dir="ltr" maxLength={30} autoComplete="off" value={form.customerPhone} onChange={set('customerPhone')} placeholder="+212 6..." className={input} /></label>
        <div className="grid grid-cols-2 gap-4">
          <label className="block text-sm font-medium text-foreground">
            {tx('The car leaves on')}
            <input required type="date" min={todayIso()} value={form.from} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value, to: e.target.value && f.to <= e.target.value ? addDays(e.target.value, 3) : f.to }))} className={input} />
          </label>
          <label className="block text-sm font-medium text-foreground">{tx('The car comes back on')}<input required type="date" min={form.from ? addDays(form.from, 1) : todayIso()} value={form.to} onChange={set('to')} className={input} /></label>
        </div>
        <label className="block text-sm font-medium text-foreground">
          {tx('Type of car')}
          <select value={form.requestedCarType} onChange={set('requestedCarType')} className={input}>
            {KINDS.map((k) => <option key={k} value={k}>{tx(word(CAR_KIND, k))}</option>)}
          </select>
        </label>
        <Button type="submit" className="w-full" isLoading={saving}>{tx('Save')}</Button>
      </form>
    </Modal>
  );
}
