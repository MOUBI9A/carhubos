"use client";

import { useEffect, useState } from 'react';
import { Copy, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { fill, whatsappLink } from '@/lib/site';

export type ClientSpace = { ready: boolean; link: string | null };

/** Does this client have their own page? If not, the link that opens it. */
export function useClientSpace(customerId: string | undefined, on = true): ClientSpace | null {
  const [space, setSpace] = useState<ClientSpace | null>(null);
  useEffect(() => {
    if (!customerId || !on) return;
    let here = true;
    setSpace(null);
    api.get<ClientSpace>(`/client-space/${customerId}`).then((r) => here && setSpace(r.data), () => {});
    return () => {
      here = false;
    };
  }, [customerId, on]);
  return space;
}

export function ClientPageLink({ space, client }: { space: ClientSpace; client: { firstName: string; phone?: string | null } }) {
  const tx = useTx();
  const { showToast } = useToast();
  if (!space.link) return <p className="text-sm text-text-muted">{tx('The client logs in and sees the rentals, the contract and the invoices.')}</p>;
  const { link } = space;
  const chat = whatsappLink(client.phone ?? null, fill(tx('Hello {name}, here is your page for this rental: your dates, your contract, and a button for more days. {link}'), { name: client.firstName, link }));
  return (
    <>
      <p className="text-sm text-text-muted">{tx('Send the link. The client chooses a password and sees the rentals, the contract and the invoices.')}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {chat && <a href={chat} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-foreground/5"><MessageCircle className="h-4 w-4 shrink-0" />{tx('Send on WhatsApp')}</a>}
        <Button variant="outline" onClick={() => navigator.clipboard.writeText(link).then(() => showToast('success', tx('Link copied'), tx('You can paste it in a message.')), () => showToast('danger', tx('It did not work'), link))}>
          <Copy className="h-4 w-4" /> {tx('Copy the link')}
        </Button>
      </div>
    </>
  );
}
