"use client";

import { useCallback, useEffect, useState } from 'react';
import { PageHead } from '@/components/PageHead';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { AgencyImage, CarPhoto } from '@/components/ui/AgencyImage';
import { Calendar, AlertTriangle, ReceiptText, RefreshCw, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import api from '@/lib/api';
import { useTranslations } from 'next-intl';
import { useTx } from '@/i18n/tx';
import { useFormat } from '@/lib/useFormat';
import { Asked } from './Asked';
import { CancelRequest } from './CancelRequest';
import { MoreDays } from './MoreDays';
import { ContractLink, LeftToPay } from '../MoneyAndPaper';
import { BOOKING_STATUS_STYLES, BOOKING_STATUS_KEYS, type PortalBooking } from '../types';

function useRenterBookings(loadFailedMessage: string) {
  const [bookings, setBookings] = useState<PortalBooking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBookings = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const { data } = await api.get<PortalBooking[]>('/portal/bookings');
      setBookings(data);
    } catch {
      setError(loadFailedMessage);
    } finally {
      setIsLoading(false);
    }
  }, [loadFailedMessage]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  return { bookings, isLoading, error, refetch: fetchBookings };
}

export default function RentalHistory() {
  const tx = useTx();
  const t = useTranslations('renterHistory');
  const { date, money } = useFormat();
  const { bookings, isLoading, error, refetch } = useRenterBookings(t('loadFailed'));

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      <PageHead title={t('title')} text={t('subtitle')}>
        <Link href="/portal/book" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-action px-5 text-sm font-semibold text-action-foreground hover:bg-action-hover">
          <Plus className="h-4 w-4" />
          {t('bookCar')}
        </Link>
      </PageHead>

      <Asked />

      {isLoading ? (
        <div className="grid grid-cols-1 gap-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="flex items-center gap-6">
              <Skeleton className="w-24 h-16 rounded-lg shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="w-1/3 h-4" />
                <Skeleton className="w-1/5 h-2.5" />
                <Skeleton className="w-1/2 h-3" />
              </div>
              <Skeleton className="w-20 h-8 rounded-lg shrink-0" />
            </Card>
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center min-h-[40vh] gap-6 animate-in fade-in duration-500">
          <div className="w-20 h-20 rounded-3xl bg-danger/10 flex items-center justify-center border border-danger/20">
            <AlertTriangle className="w-8 h-8 text-danger" />
          </div>
          <div className="text-center">
            <p className="text-sm font-semibold text-foreground">{t('historyUnavailable')}</p>
            <p className="text-xs text-text-muted mt-2 max-w-sm leading-relaxed">{error}</p>
          </div>
          <Button variant="outline" onClick={refetch}>
            <RefreshCw className="w-4 h-4 me-2" /> {t('retry')}
          </Button>
        </div>
      ) : bookings.length === 0 ? (
        <Card padding="none" className="overflow-hidden animate-in fade-in duration-500">
          <AgencyImage
            src="/img/car-street.webp"
            alt=""
            slot="car"
            ratio="21 / 9"
            rounded="rounded-none"
          />
          <div className="px-8 py-10 flex flex-col items-center text-center">
            <h3 className="text-lg font-semibold tracking-tight text-foreground">{t('noRentals')}</h3>
            <p className="text-sm text-text-muted mt-2 max-w-sm leading-relaxed">{t('noRentalsBody')}</p>
            <div className="mt-6">
              <Link href="/portal/book">
                <Button>
                  <Plus className="w-4 h-4 me-2" /> {t('bookFirst')}
                </Button>
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {bookings.map((item) => {
            const style = BOOKING_STATUS_STYLES[item.status];
            return (
              <Card key={item.id} className="space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-center gap-5 min-w-0">
                  <CarPhoto
                    src={item.car.imageUrl}
                    alt={`${item.car.brand} ${item.car.model}`}
                    className="w-24 shrink-0"
                    rounded="rounded-lg"
                  />
                  <div className="min-w-0">
                    <h4 dir="auto" className="font-semibold text-lg tracking-tight text-foreground truncate">
                      {item.car.brand} {item.car.model}{' '}
                      <span className="text-text-faint text-sm font-normal">{item.car.year}</span>
                    </h4>
                    <p dir="auto" className="mt-0.5 truncate text-sm text-text-muted">{item.car.agency?.name}</p>
                    <p dir="ltr" className="mt-0.5 text-sm text-text-muted rtl:text-end">
                      {item.car.licensePlate}
                    </p>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 mt-1.5">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-text-faint shrink-0" />
                        <span className="text-xs text-text-muted">
                          {date(item.startDate)} – {date(item.endDate)}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'w-fit flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border',
                          style.chip,
                        )}
                      >
                        {t(BOOKING_STATUS_KEYS[item.status])}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-6 border-t md:border-t-0 border-hairline pt-4 md:pt-0 shrink-0">
                  <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-1 md:block md:w-auto md:text-end">
                    <div>
                    <p className="text-sm text-text-muted">{t('totalPrice')}</p>
                    <p className="mt-0.5 text-lg font-semibold tabular text-foreground">{money(item.totalPrice)}</p>
                    <p className="text-sm"><LeftToPay booking={item} /></p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 md:mt-1.5 md:justify-end">
                    <ContractLink booking={item} />
                    {item.bills?.[0] && (
                      <a href={`${api.defaults.baseURL}/public/bills/${item.bills[0].token}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"><ReceiptText className="h-4 w-4" />{tx('Invoice')}</a>
                    )}
                    </div>
                  </div>
                </div>
              </div>
              <MoreDays booking={item} onAsked={refetch} />
              {item.status === 'REQUESTED' && <CancelRequest path={`/portal/bookings/${item.id}/cancel`} onDone={refetch} />}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
