"use client";

import { useEffect, useState } from 'react';
import { Copy, MessageCircle } from 'lucide-react';
import { Stars } from '@/components/Stars';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { fill, whatsappLink } from '@/lib/site';
import type { Booking } from './types';

type Asked = { link: string; rating: number | null; comment: string | null };

/** After the car is back: the link where the client says how it was. */
export function ReviewAsk({ booking }: { booking: Booking }) {
  const { can } = useAuth();
  return booking.status === 'COMPLETED' && can('booking.return') ? <Box booking={booking} /> : null;
}

function Box({ booking }: { booking: Booking }) {
  const tx = useTx();
  const { showToast } = useToast();
  const [asked, setAsked] = useState<Asked | null>(null);
  useEffect(() => {
    let on = true;
    api.post<Asked>('/reviews/ask', { bookingId: booking.id }).then((r) => on && setAsked(r.data), () => {});
    return () => {
      on = false;
    };
  }, [booking.id]);
  if (!asked) return null;
  const chat = whatsappLink(booking.customer.phone ?? null, fill(tx('Hello {name}, thank you for your rental. How was it? You can tell us here: {link}'), { name: booking.customer.firstName, link: asked.link }));
  return (
    <section className="rounded-2xl border border-hairline p-4">
      <h3 className="text-sm font-semibold text-foreground">{tx('Opinion of the client')}</h3>
      {asked.rating ? (
        <div className="mt-3">
          <Stars value={asked.rating} size="h-5 w-5" />
          {asked.comment && <p dir="auto" className="mt-2 w-fit whitespace-pre-line text-sm text-foreground [overflow-wrap:anywhere]">{asked.comment}</p>}
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-text-muted">{tx('Send the link to the client. The stars appear on your website.')}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {chat && <a href={chat} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-foreground/5"><MessageCircle className="h-4 w-4 shrink-0" />{tx('Ask on WhatsApp')}</a>}
            <Button
              variant="outline"
              onClick={() => navigator.clipboard.writeText(asked.link).then(() => showToast('success', tx('Link copied'), tx('You can paste it in a message.')), () => showToast('danger', tx('It did not work'), asked.link))}
            >
              <Copy className="h-4 w-4" /> {tx('Copy the link')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
