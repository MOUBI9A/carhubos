"use client";

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { useTx } from '@/i18n/tx';
import { errorText } from '@/app/(owner)/dashboard/website/types';
import type { CarDetail } from '@/app/(owner)/dashboard/fleet/types';
import { CarFields, carBody, carProblem, EMPTY_CAR, type CarForm } from './CarFields';
import { CarPhotos } from './CarPhotos';

const formOf = (car: CarDetail): CarForm => ({
  brand: car.brand,
  model: car.model,
  year: String(car.year),
  licensePlate: car.licensePlate,
  pricePerDay: String(car.pricePerDay),
  fuelType: car.fuelType,
  gearbox: car.gearbox,
  category: car.category ?? '',
  seats: car.seats ? String(car.seats) : '',
  mileage: car.mileage ? String(car.mileage) : '',
  nextServiceKm: car.nextServiceKm ? String(car.nextServiceKm) : '',
});

/** Price, photos, details of one car, and whether clients see it on the website. */
export function EditCarModal({ car, isOpen, onClose, onSaved }: { car: CarDetail; isOpen: boolean; onClose: () => void; onSaved: () => void }) {
  const tx = useTx();
  const { showToast } = useToast();
  const [form, setForm] = useState<CarForm>(EMPTY_CAR);
  const [onWebsite, setOnWebsite] = useState(true);
  const [photos, setPhotos] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(formOf(car));
    setOnWebsite(car.onWebsite !== false);
    setPhotos(car.photos?.length ? car.photos : car.imageUrl ? [car.imageUrl] : []);
    setProblem('');
    // Only when the window opens: typing must not be lost when the page behind loads again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing = carProblem(form);
    setProblem(missing ?? '');
    if (missing) return;
    setSaving(true);
    try {
      await api.patch(`/cars/${car.id}`, { ...carBody(form), onWebsite });
      showToast('success', tx('Saved'), `${form.brand} ${form.model}`);
      onSaved();
      onClose();
    } catch (err) {
      setProblem(errorText(err, 'The car was not saved. Check your internet and try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={tx('Change this car')} size="lg">
      <form onSubmit={save} noValidate className="space-y-7">
        <div>
          <p className="mb-2 text-sm font-medium text-foreground">{tx('Photos')} <span className="font-normal text-text-muted">{tx('(saved at once)')}</span></p>
          <CarPhotos
            carId={car.id}
            photos={photos}
            onChange={(next) => {
              setPhotos(next);
              onSaved();
            }}
          />
        </div>
        <CarFields form={form} onChange={setForm} />
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-hairline px-4 py-3 has-checked:border-primary has-checked:bg-primary/5">
          <input type="checkbox" checked={onWebsite} onChange={(e) => setOnWebsite(e.target.checked)} className="h-5 w-5 accent-primary" />
          <span className="font-medium">{tx('Show this car on my website')}</span>
        </label>
        {problem && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{tx(problem)}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={saving}>{tx('Cancel')}</Button>
          <Button type="submit" size="lg" isLoading={saving}>{tx('Save')}</Button>
        </div>
      </form>
    </Modal>
  );
}
