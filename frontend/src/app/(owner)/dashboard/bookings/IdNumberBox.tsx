"use client";

import { useId, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { cn } from '@/lib/utils';
import { errorText } from '../website/types';

const KINDS = [['CIN', 'ID card'], ['PASSPORT', 'Passport']] as const;

/** The client asked from the website, so the ID number is not known. It is needed before the car leaves. */
export function IdNumberBox({ customerId, onSaved }: { customerId: string; onSaved: (identityNumber: string) => void }) {
  const tx = useTx();
  const id = useId();
  const [type, setType] = useState<string>('CIN');
  const [number, setNumber] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const identityNumber = number.trim().toUpperCase();
    if (identityNumber.length < 4) {
      setProblem(tx('Write the number of the ID card or passport.'));
      return;
    }
    setSaving(true);
    setProblem('');
    try {
      await api.patch(`/customers/${customerId}`, { identityType: type, identityNumber });
      onSaved(identityNumber);
    } catch (err) {
      const said = errorText(err, '');
      const twin = said.match(/^This ID number already belongs to (.+)$/)?.[1];
      setProblem(twin ? tx('This ID number already belongs to {name}.').replace('{name}', twin) : tx('The number was not saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className="rounded-2xl border border-warning/50 bg-warning/10 p-4">
      <label htmlFor={id} className="block font-semibold text-foreground">{tx('Look at the ID card, then write its number')}</label>
      <p className="mt-1 text-sm text-text-muted">{tx('This client asked from your website. The number goes on the contract.')}</p>
      <div className="mt-3 flex gap-2" role="group" aria-label={tx('ID card or passport')}>
        {KINDS.map(([key, name]) => (
          <button
            key={key}
            type="button"
            aria-pressed={type === key}
            onClick={() => setType(key)}
            className={cn('h-10 rounded-full border px-4 text-sm font-semibold', type === key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface text-foreground')}
          >
            {tx(name)}
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input
          id={id}
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="AB123456"
          autoComplete="off"
          autoCapitalize="characters"
          dir="ltr"
          aria-invalid={!!problem}
          className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-surface px-4 text-sm text-foreground outline-none focus:border-primary"
        />
        <Button type="submit" isLoading={saving}>{tx('Save')}</Button>
      </div>
      {problem && <p role="alert" className="mt-2 text-sm font-medium text-danger">{problem}</p>}
    </form>
  );
}
