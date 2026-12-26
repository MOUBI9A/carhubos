"use client";

import Link from 'next/link';
import { Check, FileSignature, FileText } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { count } from '@/lib/numbers';
import { fill } from '@/lib/site';
import type { PortalBooking } from './types';

/** "250 MAD left to pay" or "All paid". Nothing before the agency said yes. */
export function LeftToPay({ booking }: { booking: PortalBooking }) {
  const tx = useTx();
  if (booking.status === 'REQUESTED' || booking.status === 'CANCELLED' || booking.left === undefined) return null;
  return Number(booking.left) > 0 ? (
    <span className="font-medium text-warning">{fill(tx('{n} MAD left to pay'), { n: count(Number(booking.left), { maximumFractionDigits: 2 }) })}</span>
  ) : (
    <span className="inline-flex items-center gap-1 font-medium text-success"><Check className="h-4 w-4" />{tx('Everything is paid')}</span>
  );
}

/** The contract that the agency made: one press to sign it on this phone. */
export function ContractLink({ booking, strong }: { booking: PortalBooking; strong?: boolean }) {
  const tx = useTx();
  if (!booking.contract) return null;
  const toSign = booking.contract.status === 'SENT' && booking.status !== 'COMPLETED';
  if (booking.contract.status === 'SENT' && !toSign) return null;
  return (
    <Link
      href={`/sign/${booking.contract.token}`}
      className={
        toSign && strong
          ? 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-action px-4 text-sm font-semibold text-action-foreground hover:bg-action-hover'
          : 'inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary hover:underline'
      }
    >
      {toSign ? <FileSignature className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
      {tx(toSign ? 'Sign the contract' : 'Contract')}
    </Link>
  );
}
