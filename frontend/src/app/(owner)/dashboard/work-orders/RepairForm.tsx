"use client";

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { count } from '@/lib/numbers';
import { cn } from '@/lib/utils';
import { priceOf, URGENCY, type Part, type Repair, type Urgency } from './repair';

const input = 'mt-1.5 h-12 w-full rounded-xl border border-hairline bg-surface px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary focus:ring-2 focus:ring-primary/20';
const small = 'h-11 w-full min-w-0 rounded-lg border border-hairline bg-surface px-3 text-base text-foreground outline-none placeholder:text-text-faint focus:border-primary focus:ring-2 focus:ring-primary/20';

interface Row {
  name: string;
  quantity: string;
  unitPrice: string;
  partNumber?: string;
}
interface CarChoice {
  value: string;
  label: string;
}
const number = (text: string) => Math.max(0, Number(text.replace(',', '.')) || 0);

/** One form for a new repair and for a repair where something changes on the way. */
export function RepairForm({ repair, carId, onClose, onSaved }: { repair: Repair | null; carId?: string; onClose: () => void; onSaved: (isNew: boolean) => void }) {
  const tx = useTx();
  const [mine, setMine] = useState<CarChoice[]>([]);
  const [others, setOthers] = useState<CarChoice[]>([]);
  const [vatRate, setVatRate] = useState(20);
  const [car, setCar] = useState(repair?.fleetCarId ? `f:${repair.fleetCarId}` : repair?.vehicleId ? `v:${repair.vehicleId}` : carId ? `f:${carId}` : '');
  const [what, setWhat] = useState(repair?.description ?? '');
  const [urgency, setUrgency] = useState<Urgency>(repair?.priority ?? 'MEDIUM');
  const [hours, setHours] = useState(repair ? String(Number(repair.laborHours)) : '');
  const [rate, setRate] = useState(repair ? String(Number(repair.laborRate)) : '');
  const [rows, setRows] = useState<Row[]>((repair?.lineItems ?? []).map((p) => ({ name: p.name, quantity: String(p.quantity), unitPrice: String(p.unitPrice), partNumber: p.partNumber })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const label = (c: { brand: string; model: string; licensePlate?: string | null; year?: number | null }) => [`${c.brand} ${c.model}`, c.licensePlate || c.year].filter(Boolean).join(', ');
    api.get('/cars').then(({ data }) => live && setMine(data.filter((c: { status: string }) => c.status !== 'OUT_OF_SERVICE').map((c: never) => ({ value: `f:${(c as { id: string }).id}`, label: label(c) })))).catch(() => undefined);
    // Cars of clients come from the page of the diagnostics.
    api.get('/diagnostics/vehicles').then(({ data }) => live && setOthers(data.filter((c: { fleetCarId?: string | null }) => !c.fleetCarId).map((c: never) => ({ value: `v:${(c as { id: string }).id}`, label: label(c) })))).catch(() => undefined);
    api.get('/agencies/me').then(({ data }) => live && setVatRate(Number(data.vatRate ?? 20))).catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const parts: Part[] = rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), quantity: number(r.quantity) || 1, unitPrice: number(r.unitPrice), ...(r.partNumber ? { partNumber: r.partNumber } : {}) }));
  const price = priceOf(number(hours), number(rate), parts, vatRate);
  const row = (i: number, change: Partial<Row>) => setRows((all) => all.map((r, n) => (n === i ? { ...r, ...change } : r)));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const body = { description: what.trim(), priority: urgency, laborHours: number(hours), laborRate: number(rate), parts };
    try {
      if (repair) await api.patch(`/work-orders/${repair.id}`, body);
      else await api.post('/work-orders', { ...body, ...(car.startsWith('f:') ? { fleetCarId: car.slice(2) } : car ? { vehicleId: car.slice(2) } : {}) });
      onSaved(!repair);
    } catch {
      setError('Not saved. Check your connection and try again.');
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={tx(repair ? 'Change the repair' : 'New repair')} size="lg">
      <form onSubmit={save} className="space-y-6">
        {!repair && (
          <label className="block text-sm font-medium">
            {tx('Which car?')}
            <select required value={car} onChange={(e) => setCar(e.target.value)} className={input}>
              <option value="">{tx('Choose the car')}</option>
              {others.length ? (
                <>
                  <optgroup label={tx('My cars')}>{mine.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</optgroup>
                  <optgroup label={tx('Cars of clients')}>{others.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</optgroup>
                </>
              ) : (
                mine.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)
              )}
            </select>
          </label>
        )}
        <label className="block text-sm font-medium">
          {tx('What must be done?')}
          <textarea required rows={3} maxLength={2000} value={what} onChange={(e) => setWhat(e.target.value)} placeholder={tx('For example: change the brakes at the front')} className={cn(input, 'h-auto py-3')} />
        </label>
        <div role="radiogroup" aria-label={tx('How urgent is it?')}>
          <p className="text-sm font-medium">{tx('How urgent is it?')}</p>
          <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(URGENCY) as Urgency[]).map((u) => (
              <button key={u} type="button" role="radio" aria-checked={urgency === u} onClick={() => setUrgency(u)} className={cn('min-h-11 rounded-xl border px-3 text-sm font-medium', urgency === u ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface hover:border-primary')}>
                {tx(URGENCY[u])}
              </button>
            ))}
          </div>
        </div>

        <fieldset>
          <legend className="text-sm font-medium">{tx('Work')}</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-3">
            <label className="text-sm text-text-muted">{tx('Hours')}<input type="number" min={0} step="any" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="2" className={input} /></label>
            <label className="text-sm text-text-muted">{tx('Price of one hour (MAD)')}<input type="number" min={0} step="any" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="150" className={input} /></label>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">{tx('Parts')}</legend>
          {rows.length > 0 && (
            <ul className="mt-2 space-y-3">
              {rows.map((r, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-end gap-2 rounded-xl border border-hairline p-3 sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem_2.75rem] sm:border-0 sm:p-0">
                  <label className="col-span-3 text-sm text-text-muted sm:col-span-1">{tx('Name of the part')}<input value={r.name} maxLength={120} onChange={(e) => row(i, { name: e.target.value })} className={small} /></label>
                  <label className="text-sm text-text-muted">{tx('How many')}<input type="number" min={1} step="any" inputMode="decimal" value={r.quantity} onChange={(e) => row(i, { quantity: e.target.value })} className={small} /></label>
                  <label className="text-sm text-text-muted">{tx('Price of one (MAD)')}<input type="number" min={0} step="any" inputMode="decimal" value={r.unitPrice} onChange={(e) => row(i, { unitPrice: e.target.value })} className={small} /></label>
                  <button type="button" aria-label={`${tx('Remove')} ${r.name}`} onClick={() => setRows((all) => all.filter((_, n) => n !== i))} className="flex h-11 w-11 items-center justify-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          )}
          <Button type="button" variant="outline" className="mt-3" onClick={() => setRows((all) => [...all, { name: '', quantity: '1', unitPrice: '' }])}><Plus className="h-4 w-4" />{tx('Add a part')}</Button>
        </fieldset>

        <dl aria-live="polite" className="space-y-1.5 rounded-2xl bg-surface-raised p-4 text-sm">
          {[['Work', price.work], ['Parts', price.pieces], ...(vatRate ? [['VAT', price.vat]] : [])].map(([name, value]) => (
            <div key={name} className="flex justify-between gap-4 text-text-muted"><dt>{tx(name as string)}{name === 'VAT' && ` ${vatRate}%`}</dt><dd className="tabular">{count(value as number, { maximumFractionDigits: 2 })} {tx('MAD')}</dd></div>
          ))}
          <div className="flex justify-between gap-4 border-t border-hairline pt-2 text-base font-semibold text-foreground"><dt>{tx('Total')}</dt><dd className="tabular">{count(price.total, { maximumFractionDigits: 2 })} {tx('MAD')}</dd></div>
        </dl>

        {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{tx(error)}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" size="lg" onClick={onClose}>{tx('Cancel')}</Button>
          <Button type="submit" size="lg" isLoading={busy}>{tx('Save')}</Button>
        </div>
      </form>
    </Modal>
  );
}
