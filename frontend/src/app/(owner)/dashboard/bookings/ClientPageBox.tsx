"use client";

import { ClientPageLink, useClientSpace } from '@/components/client/ClientPageLink';
import { useTx } from '@/i18n/tx';
import { useAuth } from '@/lib/contexts/AuthContext';
import { Part } from './Part';
import type { Booking } from './types';

/** The client can follow this rental on their own phone. */
export function ClientPageBox({ booking }: { booking: Booking }) {
  const tx = useTx();
  const { can } = useAuth();
  const space = useClientSpace(booking.customer.id, can('customer.view') && booking.status !== 'CANCELLED');
  if (!space) return null;
  return (
    <Part name="client-page" title="Page of the client" status={tx(space.ready ? 'Open' : 'Not yet')} tone={space.ready ? 'done' : 'plain'}>
      <ClientPageLink space={space} client={booking.customer} />
    </Part>
  );
}
