"use client";

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useFormatter } from '@/i18n/format';
import { AlertCircle, Check, Loader2, MapPin, Phone } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

interface EstimateData {
  orderNumber: string;
  status: string;
  description: string;
  customerNotes: string | null;
  laborHours: number;
  laborRate: number;
  laborTotal: number;
  partsTotal: number;
  taxAmount: number;
  totalAmount: number;
  parts: Array<{ partNumber?: string; name?: string; quantity?: number; unitPrice?: number }>;
  agency: { name: string; city: string; address: string | null; businessPhone: string | null };
  vehicle: { brand: string; model: string; year: number | null; licensePlate: string | null };
}

const field =
  'w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** Opened from a link the workshop sends: what will be done, what it costs, one button to say yes. */
export default function EstimateApprovalPage() {
  const { token } = useParams<{ token: string }>();
  const tx = useTx();
  const format = useFormatter();
  const [estimate, setEstimate] = useState<EstimateData | null>(null);
  const [state, setState] = useState<'loading' | 'missing' | 'ready' | 'accepted' | 'stopped'>('loading');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    api
      .get<EstimateData>(`/public/estimates/${token}`)
      .then(({ data }) => {
        if (!live) return;
        setEstimate(data);
        setState(['DRAFT', 'AWAITING_APPROVAL'].includes(data.status) ? 'ready' : data.status === 'CANCELLED' ? 'stopped' : 'accepted');
      })
      .catch(() => live && setState('missing'));
    return () => {
      live = false;
    };
  }, [token]);

  const accept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      await api.post(`/public/estimates/${token}/approve`, { customerName: name.trim(), notes });
      setState('accepted');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('Your answer was not sent. Try again, or call the workshop.');
    } finally {
      setSending(false);
    }
  };

  const money = (n: number) => `${format.number(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${tx('MAD')}`;

  if (state === 'loading' || state === 'missing' || !estimate) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
        {state === 'missing' ? (
          <Card className="max-w-md p-8 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-danger" />
            <h1 className="mt-4 text-xl font-semibold">{tx('This link no longer works')}</h1>
            <p className="mt-2 text-sm text-text-muted">{tx('Ask the workshop to send you a new link.')}</p>
          </Card>
        ) : (
          <Loader2 className="h-8 w-8 animate-spin text-primary" aria-label={tx('Loading…')} />
        )}
      </main>
    );
  }

  const { agency, vehicle } = estimate;
  const lines = [
    { name: tx('Work'), note: `${format.number(estimate.laborHours)} h × ${money(estimate.laborRate)}`, total: estimate.laborTotal },
    ...estimate.parts.map((p) => {
      const count = p.quantity || 1;
      return { name: p.name || tx('Part'), note: `${count} × ${money(p.unitPrice || 0)}`, total: count * (p.unitPrice || 0) };
    }),
    // Older repairs only keep the total of the parts.
    ...(estimate.parts.length === 0 && estimate.partsTotal > 0 ? [{ name: tx('Parts'), note: '', total: estimate.partsTotal }] : []),
  ];

  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground sm:py-10">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2 text-sm font-semibold"><BrandMark className="h-6 w-6 text-primary" />CarHub</span>
          <LocaleSwitcher className="text-sm" />
        </div>

        <header>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{tx('Repair price for your car')}</h1>
          <p className="mt-1 text-text-muted">
            {vehicle.brand} {vehicle.model}
            {vehicle.licensePlate && <>, <bdi>{vehicle.licensePlate}</bdi></>}
          </p>
        </header>

        {state === 'accepted' && (
          <Card className="border-success/40 bg-success/10 p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Check className="h-5 w-5 text-success" />{tx('You accepted this price')}</h2>
            <p className="mt-1 text-sm text-text-muted">{agency.name} {tx('can start the work. They call you when the car is ready.')}</p>
          </Card>
        )}

        {state === 'stopped' && (
          <Card className="p-6">
            <h2 className="text-lg font-semibold">{tx('This repair was cancelled')}</h2>
            <p className="mt-1 text-sm text-text-muted">{tx('You have nothing to pay. Call the workshop if you have a question.')}</p>
          </Card>
        )}

        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold">{tx('What will be done')}</h2>
          <p className="mt-2 whitespace-pre-line text-text-muted">{estimate.description}</p>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold">{tx('What it costs')}</h2>
          <ul className="mt-3 divide-y divide-hairline">
            {lines.map((l, i) => (
              <li key={i} className="flex items-start justify-between gap-4 py-3">
                <span>
                  <span className="block font-medium">{l.name}</span>
                  {l.note && <span className="block text-sm text-text-muted">{l.note}</span>}
                </span>
                <span className="shrink-0 font-medium">{money(l.total)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-4 py-3 text-text-muted"><span>{tx('VAT')}</span><span>{money(estimate.taxAmount)}</span></li>
          </ul>
          <p className="mt-1 flex items-baseline justify-between gap-4 border-t border-border pt-4">
            <span className="text-lg font-semibold">{tx('To pay')}</span>
            <span className="text-2xl font-semibold text-primary">{money(estimate.totalAmount)}</span>
          </p>
        </Card>

        {state === 'ready' && (
          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-semibold">{tx('Do you agree?')}</h2>
            <p className="mt-1 text-sm text-text-muted">{tx('When you accept, the workshop starts the repair for this price.')}</p>
            <form onSubmit={accept} className="mt-4 space-y-4">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{tx('Your full name')}</span>
                <input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={field} />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{tx('A message for the workshop (optional)')}</span>
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={field} />
              </label>
              {error && <p role="alert" className="text-sm font-medium text-danger">{tx(error)}</p>}
              <Button type="submit" size="lg" className="w-full" isLoading={sending}>
                <Check className="h-5 w-5" />
                {tx('I accept')} {money(estimate.totalAmount)}
              </Button>
              <p className="text-center text-sm text-text-muted">{tx('You do not agree? Call the workshop.')}</p>
            </form>
          </Card>
        )}

        <footer className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-text-muted">
          <span className="font-medium text-foreground">{agency.name}</span>
          {agency.city && <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{agency.address ? `${agency.address}, ` : ''}{agency.city}</span>}
          {agency.businessPhone && <a href={`tel:${agency.businessPhone}`} className="flex items-center gap-1.5 text-primary"><Phone className="h-4 w-4" /><bdi>{agency.businessPhone}</bdi></a>}
        </footer>
      </div>
    </main>
  );
}
