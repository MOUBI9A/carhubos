"use client";

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormatter } from '@/i18n/format';
import { CalendarDays, Check, Globe, Loader2, Mail, MapPin, MessageCircle, MessageSquareText, Phone, X } from 'lucide-react';
import { Can } from '@/components/Can';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHead } from '@/components/PageHead';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { loadTexts, translate } from '@/i18n/tx';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { EXTRA_WORD } from '@/lib/extras';
import type { ExtraKind } from '@/lib/price';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { daysBetween, fill, telLink } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { cn } from '@/lib/utils';
import { errorText } from '../website/types';

interface WebRequest {
  id: string;
  startDate: string;
  endDate: string;
  price: number;
  name: string;
  phone: string;
  email: string | null;
  message: string | null;
  /** Where and at what hour the visitor wants the car. */
  place?: string | null;
  time?: string | null;
  /** "CHILD_SEAT:150": what the visitor ticked, with its price. */
  extras: string[];
  locale: string;
  source: 'SITE' | 'MARKET';
  status: 'NEW' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN';
  createdAt: string;
  bookingId: string | null;
  whatsapp: string | null;
  free: boolean;
  late: boolean;
  /** The client of the agency who has this phone already. */
  client?: { id: string; name: string; blocked: boolean } | null;
  car: { id: string; brand: string; model: string; year: number; licensePlate: string; imageUrl: string | null };
}

/** People who asked for a car on the website. Call, then say yes or no. */
export default function RequestsPage() {
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<WebRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<'NEW' | 'DONE'>('NEW');
  const [busy, setBusy] = useState<string | null>(null);
  const [refusing, setRefusing] = useState<WebRequest | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<WebRequest[]>('/web-requests');
      // The first message to a visitor is in the language the visitor used.
      await Promise.all([...new Set(data.map((r) => r.locale))].map((l) => loadTexts(l)));
      setItems(data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  // New requests appear by themselves while the page is open.
  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 60_000);
    window.addEventListener('focus', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [load]);

  const accept = async (r: WebRequest) => {
    setBusy(r.id);
    try {
      const { data } = await api.post<{ bookingId: string }>(`/web-requests/${r.id}/accept`);
      showToast('success', tx('Booked'), fill(tx('{car} is kept for {name}.'), { car: `${r.car.brand} ${r.car.model}`, name: r.name }));
      router.push(`/dashboard/bookings?booking=${data.bookingId}`);
    } catch (err) {
      const blocked = (err as { response?: { status?: number } }).response?.status === 403;
      showToast('danger', tx('The car was not booked'), tx(blocked ? 'This client is blocked, or a paper of the car has ended.' : errorText(err, 'Check your internet and try again.')));
      load();
    } finally {
      setBusy(null);
    }
  };
  const decline = async (r: WebRequest) => {
    setBusy(r.id);
    try {
      await api.post(`/web-requests/${r.id}/decline`);
      setRefusing(null);
      await load();
    } catch (err) {
      showToast('danger', tx('Not saved'), tx(errorText(err, 'Check your internet and try again.')));
      load();
    } finally {
      setBusy(null);
    }
  };

  const waiting = items?.filter((r) => r.status === 'NEW') ?? [];
  const shown = tab === 'NEW' ? waiting : (items?.filter((r) => r.status !== 'NEW') ?? []);
  /** The first message is written in the language the visitor used. */
  const hello = (r: WebRequest) => {
    const t = (s: string) => translate(s, r.locale);
    return fill(t('Hello {name}, this is {agency}. You asked for the {car}.'), { name: r.name.split(' ')[0], agency: user?.agencyName ?? '', car: `${r.car.brand} ${r.car.model}` });
  };
  const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-foreground/5';

  return (
    <div className="space-y-6 pb-20">
      <PageHead title={tx('Requests from your website')} text={tx('Call the client, then press Accept. The car goes into the calendar.')}>
        <Can right="settings.manage"><Link href="/dashboard/website" className={action}><Globe className="h-4 w-4" />{tx('My website')}</Link></Can>
      </PageHead>

      <div role="group" aria-label={tx('Show only')} className="flex gap-2">
        {([['NEW', 'Waiting'], ['DONE', 'Answered']] as const).map(([key, word]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={cn('min-h-11 rounded-xl border px-4 text-sm font-semibold', tab === key ? 'border-primary bg-primary text-primary-foreground' : 'border-hairline bg-surface hover:border-primary/60')}>
            {tx(word)}{key === 'NEW' && items && <span className="ms-2 opacity-80">{waiting.length}</span>}
          </button>
        ))}
      </div>

      {failed && !items ? (
        <Card className="text-center"><p className="font-semibold">{tx('Connection problem')}</p><Button variant="outline" className="mt-4" onClick={load}>{tx('Try again')}</Button></Card>
      ) : !items ? (
        <div className="space-y-4" aria-busy><Skeleton className="h-48 rounded-2xl" /><Skeleton className="h-48 rounded-2xl" /></div>
      ) : shown.length === 0 ? (
        <Card className="py-14 text-center">
          <p className="text-lg font-semibold">{tab === 'NEW' ? tx('Nobody is waiting') : tx('No answers yet')}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-text-muted">{tx('Share your website on WhatsApp, Instagram and Facebook. New requests appear here, and you get an email.')}</p>
        </Card>
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {shown.map((r) => {
            const days = daysBetween(r.startDate.slice(0, 10), r.endDate.slice(0, 10));
            const car = `${r.car.brand} ${r.car.model}`;
            return (
              <li key={r.id}>
                <Card className="flex h-full flex-col gap-4">
                  <div className="flex items-start gap-4">
                    <AgencyImage src={r.car.imageUrl} alt={car} slot="car" ratio="3 / 2" rounded="rounded-xl" className="w-24 shrink-0 sm:w-36" />
                    <div className="min-w-0 flex-1">
                      <p dir="auto" className="truncate text-lg font-semibold tracking-tight">{r.name}</p>
                      <p className="text-sm text-text-muted"><bdi dir="ltr">{r.phone}</bdi></p>
                      <p className="mt-2 font-medium">{car} <span className="whitespace-nowrap font-normal text-text-muted">{r.car.licensePlate}</span></p>
                      <p className="mt-0.5 flex gap-2 text-sm"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" /><span>{dates.medium(r.startDate)} – {dates.medium(r.endDate)}</span></p>
                      <p className="mt-0.5 text-sm font-semibold">{format.number(r.price)} {tx('MAD')} <span className="font-normal text-text-muted">{fill(tx(days === 1 ? 'for 1 day' : 'for {n} days'), { n: days })}</span></p>
                    </div>
                  </div>
                  {r.extras.length > 0 && <p className="text-sm text-foreground"><span className="text-text-muted">{tx('Extras')}: </span>{r.extras.map((e) => tx(EXTRA_WORD[e.split(':')[0] as ExtraKind] ?? 'Other cost')).join(', ')}</p>}
                  {(r.time || r.place) && (
                    <p dir="auto" className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <MapPin className="h-4 w-4 shrink-0 text-primary" />
                      {tx('Wants the car')}: {[r.time, r.place].filter(Boolean).join(', ')}
                    </p>
                  )}
                  {r.message && <p className="flex gap-2 rounded-xl bg-surface-raised px-4 py-3 text-sm [overflow-wrap:anywhere]"><MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />{r.message}</p>}
                  <p className="text-xs text-text-muted">
                    {format.relativeTime(new Date(r.createdAt), new Date())}, {tx(r.source === 'MARKET' ? 'from the CarHub marketplace' : 'from your website')}
                  </p>
                  {r.status === 'NEW' ? (
                    <>
                      {(r.late || !r.free) && (
                        <p className="rounded-xl bg-warning/10 px-4 py-2.5 text-sm font-medium text-warning">{r.late ? tx('These days are over.') : tx('This car is no longer free on these days. Offer another car by phone.')}</p>
                      )}
                      {r.client && (
                        <p className={cn('rounded-xl px-4 py-2.5 text-sm font-medium', r.client.blocked ? 'bg-danger/10 text-danger' : 'bg-surface-raised text-foreground')}>
                          {fill(tx(r.client.blocked ? 'This phone belongs to {name}, a client you blocked.' : 'This phone belongs to your client {name}.'), { name: r.client.name })}{' '}
                          <Link href={`/dashboard/customers/${r.client.id}`} className="underline">{tx('See the client')}</Link>
                        </p>
                      )}
                      <div className="mt-auto grid gap-2 sm:grid-cols-2">
                        <div className="grid grid-cols-2 gap-2">
                          <a href={telLink(r.phone)} className={action}><Phone className="h-4 w-4 shrink-0" />{tx('Call')}</a>
                          {r.whatsapp ? <a href={`https://wa.me/${r.whatsapp}?text=${encodeURIComponent(hello(r))}`} target="_blank" rel="noopener noreferrer" className={action}><MessageCircle className="h-4 w-4 shrink-0" />WhatsApp</a> : r.email && <a href={`mailto:${r.email}`} className={action}><Mail className="h-4 w-4 shrink-0" />{tx('Email')}</a>}
                        </div>
                        <Can right="booking.manage">
                          <div className="grid grid-cols-2 gap-2">
                            <Button type="button" variant="ghost" onClick={() => setRefusing(r)} disabled={!!busy}><X className="h-4 w-4" />{tx('Refuse')}</Button>
                            <Button type="button" onClick={() => accept(r)} disabled={!!busy || !r.free || r.late}>{busy === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{tx('Accept')}</Button>
                          </div>
                        </Can>
                      </div>
                    </>
                  ) : (
                    <div className="mt-auto flex items-center justify-between gap-3">
                      <p className={cn('text-sm font-semibold', r.status === 'ACCEPTED' ? 'text-success' : 'text-text-muted')}>{tx(r.status === 'ACCEPTED' ? 'Accepted' : r.status === 'WITHDRAWN' ? 'The client cancelled' : 'Refused')}</p>
                      {r.bookingId && <Link href={`/dashboard/bookings?booking=${r.bookingId}`} className="inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline">{tx('Open the booking')}</Link>}
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Modal isOpen={!!refusing} onClose={() => setRefusing(null)} size="sm" title={tx('Refuse this request?')} description={refusing ? `${refusing.name}, ${refusing.car.brand} ${refusing.car.model}` : undefined}>
        <p className="text-sm text-text-muted">{tx('CarHub does not write to the client. Call or send a message to say no.')}</p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" onClick={() => setRefusing(null)}>{tx('Go back')}</Button>
          <Button type="button" variant="danger" onClick={() => refusing && decline(refusing)} disabled={!!busy}>{tx('Refuse')}</Button>
        </div>
      </Modal>
    </div>
  );
}
