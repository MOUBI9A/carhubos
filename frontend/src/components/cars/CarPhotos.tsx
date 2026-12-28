"use client";

import { photoUrl } from '@/lib/photo-size';
import { useState } from 'react';
import { ImagePlus, Loader2, Star, X } from 'lucide-react';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { photoForm, shrinkPhoto } from '@/lib/photo';
import { fill } from '@/lib/site';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import { errorText } from '@/app/(owner)/dashboard/website/types';

export const MAX_PHOTOS = 8;

/** Sends the photos one by one, in order; returns the photos the car has now. */
export async function sendPhotos(carId: string, files: File[]): Promise<string[] | null> {
  let photos: string[] | null = null;
  for (const file of files) {
    const { data } = await api.post<{ photos: string[] }>(`/cars/${carId}/photos`, photoForm(await shrinkPhoto(file)), { timeout: 60_000 });
    photos = data.photos;
  }
  return photos;
}

export function PhotoButton({ onPick, busy, className }: { onPick: (files: File[]) => void; busy?: boolean; className?: string }) {
  const tx = useTx();
  return (
    <label className={cn('flex aspect-[3/2] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border p-2 text-center text-sm font-semibold text-primary hover:border-primary hover:bg-primary/5 has-focus-visible:ring-2 has-focus-visible:ring-primary', busy && 'pointer-events-none opacity-60', className)}>
      {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImagePlus className="h-6 w-6" />}
      {busy ? tx('Sending…') : tx('Add photos')}
      <input
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label={tx('Add photos')}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) onPick(files);
        }}
      />
    </label>
  );
}

/** The photos of a car that is saved already. The first one is the one people see in the lists. */
export function CarPhotos({ carId, photos, onChange }: { carId: string; photos: string[]; onChange: (photos: string[]) => void }) {
  const tx = useTx();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<string[] | null>) => {
    setBusy(true);
    try {
      const next = await job();
      if (next) onChange(next);
    } catch (err) {
      showToast('danger', tx('Not saved'), tx(errorText(err, 'Check your internet and try again.')));
    } finally {
      setBusy(false);
    }
  };
  const call = async (what: 'main' | 'remove', url: string) =>
    (what === 'main' ? await api.patch<{ photos: string[] }>(`/cars/${carId}/photos/main`, { url }) : await api.post<{ photos: string[] }>(`/cars/${carId}/photos/remove`, { url })).data.photos;
  const round = 'absolute grid h-11 w-11 place-items-center rounded-lg bg-white/95 text-[#1a1923] shadow-sm hover:bg-white disabled:opacity-50';
  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((url, i) => (
          <li key={url} className="relative overflow-hidden rounded-xl bg-surface-raised">
            <img src={photoUrl(url, 'card')} onError={(e) => { if (e.currentTarget.src !== url) e.currentTarget.src = url; }} alt={fill(tx('Photo {n}'), { n: i + 1 })} loading="lazy" className="aspect-[3/2] w-full object-cover" />
            {i === 0 ? (
              <span className="absolute bottom-2 start-2 rounded-lg bg-white/95 px-2 py-1 text-xs font-semibold text-[#1a1923]">{tx('First photo')}</span>
            ) : (
              <button type="button" disabled={busy} onClick={() => run(() => call('main', url))} aria-label={tx('Make it the first photo')} title={tx('Make it the first photo')} className={cn(round, 'bottom-2 start-2')}><Star className="h-4 w-4" /></button>
            )}
            <button type="button" disabled={busy} onClick={() => run(() => call('remove', url))} aria-label={tx('Remove the photo')} title={tx('Remove the photo')} className={cn(round, 'end-2 top-2')}><X className="h-4 w-4" /></button>
          </li>
        ))}
        {photos.length < MAX_PHOTOS && <li><PhotoButton busy={busy} onPick={(files) => run(() => sendPhotos(carId, files.slice(0, MAX_PHOTOS - photos.length)))} /></li>}
      </ul>
    </div>
  );
}
