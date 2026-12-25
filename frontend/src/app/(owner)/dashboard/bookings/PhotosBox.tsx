"use client";

import Link from 'next/link';
import { Camera, Columns2 } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { useAuth } from '@/lib/contexts/AuthContext';
import { Part } from './Part';
import type { Booking } from './types';

const link = 'flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-foreground/5';

export const hasPhotos = (b: Booking, phase: 'OUT' | 'IN') => !!b.guardianReports?.some((r) => r.phase === phase);

/** Photos and a video before the car leaves, and again when it is back. Then nobody argues about a scratch. */
export function PhotosBox({ booking }: { booking: Booking }) {
  const tx = useTx();
  const { can } = useAuth();
  const { status, guardianReports } = booking;
  if (!guardianReports || !['APPROVED', 'ACTIVE', 'OVERDUE', 'COMPLETED'].includes(status) || (!can('inspection.perform') && !guardianReports.length)) return null;
  const [before, after] = [hasPhotos(booking, 'OUT'), hasPhotos(booking, 'IN')];
  const back = status === 'COMPLETED';
  /** Somebody began and did not send it to the client yet. */
  const begun = guardianReports.find((r) => r.status === 'DRAFT')?.phase;
  const phase = begun ?? (back || (before && status !== 'APPROVED') ? 'IN' : 'OUT');
  const done = !begun && before && (after || !back);
  const to = (p?: string) => `/dashboard/guardian?booking=${booking.id}${p ? `&phase=${p}` : ''}`;

  return (
    <Part name="photos" title="Photos of the car" status={tx(begun ? 'Not finished' : before && after ? 'Before and after' : before ? 'Before the rental' : after ? 'After the rental' : 'Not taken')} tone={done ? 'done' : begun ? 'todo' : 'plain'}>
      <div className="space-y-3">
        {!(before && after && !begun) && (
          <p className="text-sm text-text-muted">
            {tx(phase === 'OUT' ? 'One video and three photos before the car leaves. The client sees them on the phone and agrees.' : 'Film the car again when it is back. You see before and after side by side.')}
          </p>
        )}
        {before && after && !begun ? (
          <Link href={to()} className={link}><Columns2 className="h-4 w-4 shrink-0" />{tx('See before and after')}</Link>
        ) : (
          <>
            {can('inspection.perform') && <Link href={to(phase)} className={link}><Camera className="h-4 w-4 shrink-0" />{tx(phase === 'OUT' ? 'Film the car before the rental' : 'Film the car after the rental')}</Link>}
            {before && phase === 'IN' && <Link href={to('OUT')} className="flex min-h-10 items-center text-sm font-semibold text-primary hover:underline">{tx('See the photos from before')}</Link>}
          </>
        )}
      </div>
    </Part>
  );
}
