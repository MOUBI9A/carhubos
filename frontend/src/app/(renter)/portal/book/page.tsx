"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { AgencyImage, CarPhoto } from '@/components/ui/AgencyImage';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { AlertTriangle, Calendar, CheckCircle2, Filter, Info, MapPin, RefreshCw } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import { useTranslations } from 'next-intl';
import api from '@/lib/api';
import { useFormat } from '@/lib/useFormat';
import { FUEL_WORD } from '@/lib/car-list';

type PublicCar = {
  id: string;
  brand: string;
  model: string;
  year: number;
  pricePerDay: number;
  imageUrl?: string | null;
  fuelType?: string | null;
  gearbox?: string | null;
  agency?: { name?: string | null; city?: string | null } | null;
};

/** Paginated envelope returned by `GET /public/fleet` when page/pageSize are sent. */
type PublicFleetPage = {
  items: PublicCar[];
  total: number;
  page: number;
  pageSize: number;
};

/** Matches the server-side ceiling on the public fleet endpoint. */
const FLEET_PAGE_SIZE = 60;

const dayPlus = (from: string, days: number) => {
  const d = new Date(`${from}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

export default function BookCar() {
  const t = useTranslations('renterBook');
  const tx = useTx();
  const router = useRouter();
  const { money } = useFormat();
  const today = new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState(dayPlus(today, 1));
  const [end, setEnd] = useState(dayPlus(today, 4));
  const [chosen, setChosen] = useState<PublicCar | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [cars, setCars] = useState<PublicCar[]>([]);
  const [total, setTotal] = useState(0);
  const [type, setType] = useState('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCars = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Ask for the paginated envelope explicitly. The endpoint is now bounded
      // either way (finding #3); requesting it this way means we also learn the
      // real `total`, so a truncated list can say so instead of silently
      // pretending it is the whole fleet.
      const response = await api.get<PublicFleetPage>('/public/fleet', {
        params: { page: 1, pageSize: FLEET_PAGE_SIZE },
      });
      setCars(response.data.items);
      setTotal(response.data.total);
    } catch (err: any) {
      setError(err?.response?.data?.message || t('loadFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCars();
  }, []);

  const days = Math.max(daysBetween(start, end), 0);

  const changeStart = (value: string) => {
    if (!value) return;
    setStart(value);
    if (daysBetween(value, end) < 1) setEnd(dayPlus(value, 3));
  };

  const openRequest = (car: PublicCar) => {
    setSent(false);
    setSendError(null);
    setChosen(car);
  };

  const sendRequest = async () => {
    if (!chosen) return;
    setIsSending(true);
    setSendError(null);
    try {
      await api.post('/portal/bookings', {
        carId: chosen.id,
        startDate: `${start}T10:00:00.000Z`,
        endDate: `${end}T10:00:00.000Z`,
      });
      setSent(true);
    } catch (err: any) {
      const code = err?.response?.data?.code;
      const status = err?.response?.status;
      const text = String(err?.response?.data?.message ?? '');
      setSendError(
        code === 'FIRST_RENTAL_IN_PERSON'
          ? tx('For your first rental with this agency, please contact them directly.')
          : code === 'TOO_MANY_REQUESTS_OPEN'
            ? tx('You already have several requests waiting for an answer.')
            : text.includes('already booked')
              ? tx('This car is taken on these days. The agency has added you to its waiting list.')
              : status === 403
                ? tx('This car cannot be booked online. Please contact the agency.')
                : tx('Your request was not sent. Please try again.'),
      );
    } finally {
      setIsSending(false);
    }
  };

  const visibleCars = useMemo(() => {
    if (type === 'ALL') return cars;
    return cars.filter((car) => car.fuelType?.toUpperCase() === type);
  }, [cars, type]);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <header className="space-y-5">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">{t('title')}</h1>
          <p className="text-sm text-text-muted mt-1.5">{t('subtitle')}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1fr_1.7fr_1fr_1fr] gap-4 p-4 glass-card">
          <div className="flex items-center gap-3 px-4 md:border-e md:border-hairline">
            <MapPin className="w-4 h-4 text-text-faint shrink-0" strokeWidth={1.5} />
            <div className="flex-1">
              <p className="eyebrow">{t('pickup')}</p>
              <p className="text-sm font-medium text-foreground">{t('casablanca')}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 md:border-e md:border-hairline">
            <Calendar className="w-4 h-4 text-text-faint shrink-0" strokeWidth={1.5} />
            <div className="flex-1">
              <label htmlFor="pickup-date" className="eyebrow">{t('dates')}</label>
              <div className="flex items-center gap-1.5">
                <input id="pickup-date" type="date" value={start} min={today} onChange={(e) => changeStart(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm font-medium text-foreground outline-none" />
                <span className="text-text-faint">–</span>
                <input aria-label={tx('Last day')} type="date" value={end} min={dayPlus(start, 1)} onChange={(e) => e.target.value && setEnd(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm font-medium text-foreground outline-none" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 md:border-e md:border-hairline">
            <Filter className="w-4 h-4 text-text-faint shrink-0" strokeWidth={1.5} />
            <div className="flex-1">
              <label htmlFor="vehicle-type" className="eyebrow">{t('vehicleType')}</label>
              <select id="vehicle-type" value={type} onChange={(event) => setType(event.target.value)} className="block w-full bg-transparent text-sm font-medium text-foreground outline-none">
                <option value="ALL">{t('allTypes')}</option>
                <option value="PETROL">{t('petrol')}</option>
                <option value="DIESEL">{t('diesel')}</option>
                <option value="HYBRID">{t('hybrid')}</option>
                <option value="ELECTRIC">{t('electric')}</option>
              </select>
            </div>
          </div>
          <Button className="w-full" onClick={loadCars} isLoading={isLoading}>
            <RefreshCw className="w-4 h-4 me-2" />{t('search')}
          </Button>
        </div>
      </header>

      {error ? (
        <div className="flex flex-col items-center justify-center min-h-[35vh] gap-5">
          <div className="w-14 h-14 rounded-2xl bg-danger/10 border border-danger/20 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-danger" strokeWidth={1.5} />
          </div>
          <p className="text-sm text-text-muted">{error}</p>
          <Button variant="outline" onClick={loadCars}><RefreshCw className="w-4 h-4 me-2" />{t('search')}</Button>
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6" aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => <SkeletonCard key={index} />)}
        </div>
      ) : visibleCars.length === 0 ? (
        <Card padding="none" className="overflow-hidden">
          <AgencyImage src="/img/car-street.webp" alt="" slot="empty" ratio="21 / 8" rounded="rounded-none" />
          <div className="p-8 text-center">
            <h3 className="text-lg font-semibold tracking-tight text-foreground">{t('noCars')}</h3>
            <p className="text-sm text-text-muted mt-1.5 max-w-md mx-auto leading-relaxed">{t('loadFailed')}</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {total > cars.length && (
            <p className="text-xs text-text-faint">
              {t('showingCount', { shown: cars.length, total })}
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {visibleCars.map((car) => (
            <Card key={car.id} padding="none" className="overflow-hidden group hover:translate-y-[-4px]">
              <CarPhoto
                src={car.imageUrl}
                alt={`${car.brand} ${car.model}`}
                plate={tx(FUEL_WORD[car.fuelType ?? ''] ?? '')}
                price={money(car.pricePerDay)}
                rounded="rounded-none"
                className="transition-transform duration-700 group-hover:scale-[1.01]"
              />
              <div className="p-6">
                <h3 className="text-base font-semibold tracking-tight text-foreground leading-snug mb-1.5">{car.brand} {car.model}</h3>
                <p className="eyebrow mb-2">{car.year} · {car.agency?.name || t('agency')}</p>
                <p className="text-xs text-text-faint mb-5">{car.agency?.city || t('casablanca')}</p>
                <div className="flex items-center justify-between gap-2 pt-4 border-t border-hairline">
                  <p className="font-mono tabular text-base font-semibold text-foreground">{money(car.pricePerDay)} <span className="font-sans text-xs font-normal text-text-faint">{t('perDay')}</span></p>
                  <Button size="sm" className="shrink-0" onClick={() => openRequest(car)}>{t('bookNow')}</Button>
                </div>
              </div>
            </Card>
          ))}
          </div>
        </div>
      )}

      <div className="glass-card p-6 flex items-start gap-4">
        <Info className="w-5 h-5 text-info shrink-0 mt-0.5" strokeWidth={1.5} />
        <div>
          <h4 className="text-sm font-semibold text-foreground">{tx('How it works')}</h4>
          <p className="text-xs text-text-muted mt-1 leading-relaxed">{tx('Choose your days and send a request. The agency checks it and confirms. You pay at the agency.')}</p>
        </div>
      </div>

      <Modal
        isOpen={chosen !== null}
        onClose={() => setChosen(null)}
        title={sent ? tx('Request sent') : chosen ? `${chosen.brand} ${chosen.model}` : ''}
        description={chosen?.agency?.name ?? undefined}
      >
        {chosen && sent ? (
          <div className="space-y-5 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-success" strokeWidth={1.5} />
            <p className="text-sm text-text-muted">{tx('The agency will answer soon. You can follow it in My rentals.')}</p>
            <Button className="w-full" onClick={() => router.push('/portal/history')}>{tx('See my rentals')}</Button>
          </div>
        ) : chosen ? (
          <div className="space-y-5">
            <CarPhoto src={chosen.imageUrl} alt={`${chosen.brand} ${chosen.model}`} />
            <div className="grid grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="text-xs text-text-muted">{tx('First day')}</span>
                <input type="date" value={start} min={today} onChange={(e) => changeStart(e.target.value)} className="w-full rounded-xl border border-hairline bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary" />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs text-text-muted">{tx('Last day')}</span>
                <input type="date" value={end} min={dayPlus(start, 1)} onChange={(e) => e.target.value && setEnd(e.target.value)} className="w-full rounded-xl border border-hairline bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary" />
              </label>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-hairline bg-surface-raised px-4 py-3">
              <span className="text-sm text-text-muted">{days} {tx(days === 1 ? 'day' : 'days')} × {money(chosen.pricePerDay)}</span>
              <span className="font-mono tabular text-lg font-semibold text-foreground">{money(chosen.pricePerDay * days)}</span>
            </div>
            {sendError && <p role="alert" className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">{sendError}</p>}
            <Button className="w-full" onClick={sendRequest} isLoading={isSending} disabled={days < 1}>{tx('Send request')}</Button>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
