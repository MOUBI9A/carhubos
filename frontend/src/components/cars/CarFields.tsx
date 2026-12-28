"use client";

import { useTx } from '@/i18n/tx';
import { KIND_WORD, type CarKind } from '@/lib/site';
import { KindIcon } from '@/components/market/KindIcon';
import { cn } from '@/lib/utils';

export interface CarForm {
  brand: string;
  model: string;
  year: string;
  licensePlate: string;
  pricePerDay: string;
  fuelType: string;
  gearbox: string;
  category: string;
  seats: string;
  mileage: string;
  nextServiceKm: string;
}

export const EMPTY_CAR: CarForm = { brand: '', model: '', year: String(new Date().getFullYear()), licensePlate: '', pricePerDay: '', fuelType: 'DIESEL', gearbox: 'MANUAL', category: '', seats: '5', mileage: '', nextServiceKm: '' };

const field = 'mt-1.5 w-full rounded-xl border border-hairline bg-surface px-4 py-3 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** The first thing that is missing or impossible, in plain words. */
export function carProblem(form: CarForm): string | null {
  if (!form.brand.trim() || !form.model.trim()) return 'Write the brand and the model.';
  if (!form.licensePlate.trim()) return 'Write the license plate.';
  const year = Number(form.year);
  if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1) return 'Write the year of the car, for example 2024.';
  if (!(Number(form.pricePerDay) > 0)) return 'Write the price for one day.';
  const seats = Number(form.seats);
  if (form.seats && (!Number.isInteger(seats) || seats < 1 || seats > 60)) return 'Write how many seats the car has.';
  if (form.mileage && form.nextServiceKm && Number(form.nextServiceKm) < Number(form.mileage) - 100_000) return 'Check the kilometers of the next service.';
  return null;
}

export const carBody = (form: CarForm) => ({
  brand: form.brand.trim(),
  model: form.model.trim(),
  year: Number(form.year),
  licensePlate: form.licensePlate.trim().toUpperCase(),
  pricePerDay: Number(form.pricePerDay),
  fuelType: form.fuelType,
  gearbox: form.gearbox,
  ...(form.category ? { category: form.category } : {}),
  ...(form.seats ? { seats: Number(form.seats) } : {}),
  ...(form.mileage ? { mileage: Number(form.mileage) } : {}),
  ...(form.nextServiceKm ? { nextServiceKm: Number(form.nextServiceKm) } : {}),
});

/** The same fields to add a car and to change it. */
export function CarFields({ form, onChange }: { form: CarForm; onChange: (form: CarForm) => void }) {
  const tx = useTx();
  const set = (key: keyof CarForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...form, [key]: e.target.value });
  const label = 'block text-sm font-medium text-foreground';
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <label className={label}>{tx('Brand')}<input value={form.brand} onChange={set('brand')} placeholder="Dacia" maxLength={40} className={field} /></label>
        <label className={label}>{tx('Model')}<input value={form.model} onChange={set('model')} placeholder="Logan" maxLength={60} className={field} /></label>
        <label className={label}>{tx('Year')}<input value={form.year} onChange={set('year')} type="number" inputMode="numeric" className={field} /></label>
        <label className={label}>{tx('License plate')}<input value={form.licensePlate} onChange={set('licensePlate')} placeholder="12345-A-6" maxLength={20} dir="ltr" className={cn(field, 'rtl:text-right')} /></label>
        <label className={label}>{tx('Price for one day (MAD)')}<input value={form.pricePerDay} onChange={set('pricePerDay')} type="number" min={0} step="0.01" inputMode="decimal" placeholder="350" className={field} /></label>
        <label className={label}>{tx('Seats')}<input value={form.seats} onChange={set('seats')} type="number" min={1} max={60} inputMode="numeric" className={field} /></label>
        <label className={label}>{tx('Kilometers now')}<input value={form.mileage} onChange={set('mileage')} type="number" min={0} inputMode="numeric" placeholder="45000" className={field} /></label>
        <label className={label}>{tx('Next service at (km)')}<input value={form.nextServiceKm} onChange={set('nextServiceKm')} type="number" min={0} inputMode="numeric" placeholder="55000" className={field} /></label>
        <label className={label}>
          {tx('Fuel')}
          <select value={form.fuelType} onChange={set('fuelType')} className={field}>
            {[['DIESEL', 'Diesel'], ['PETROL', 'Petrol'], ['HYBRID', 'Hybrid'], ['ELECTRIC', 'Electric']].map(([v, w]) => <option key={v} value={v}>{tx(w)}</option>)}
          </select>
        </label>
        <label className={label}>
          {tx('Gearbox')}
          <select value={form.gearbox} onChange={set('gearbox')} className={field}>
            <option value="MANUAL">{tx('Manual')}</option>
            <option value="AUTOMATIC">{tx('Automatic')}</option>
          </select>
        </label>
      </div>
      <div role="group" aria-label={tx('Kind of car')}>
        <p className="mb-2 text-sm font-medium text-foreground">{tx('Kind of car')} <span className="font-normal text-text-muted">{tx('(empty: CarHub chooses)')}</span></p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(KIND_WORD) as CarKind[]).map((k) => {
            const active = form.category === k;
            return (
              <button key={k} type="button" aria-pressed={active} onClick={() => onChange({ ...form, category: active ? '' : k })} className={cn('flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-medium', active ? 'border-primary bg-primary/10 text-primary' : 'border-hairline hover:border-primary/60')}>
                <KindIcon kind={k} className="h-4 w-auto" />{tx(KIND_WORD[k])}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
