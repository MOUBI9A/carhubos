'use client';

import { CAR_STATUS_LABEL, type CarStatus } from '../fleet/types';
import { useTranslations } from 'next-intl';
import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  Search,
  SearchX,
  Car,
  Users,
  Calendar,
  Loader2,
  ArrowRight,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/Avatar';
import { CarPhoto, AgencyImage } from '@/components/ui/AgencyImage';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/lib/utils';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { hasIdNumber } from '@/lib/id-number';
import { useTx } from '@/i18n/tx';
import { count } from '@/lib/numbers';

interface SearchResults {
  cars: Array<{
    id: string;
    brand: string;
    model: string;
    licensePlate: string;
    status: string;
    pricePerDay: number;
  }>;
  customers: Array<{
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    identityNumber: string;
    status: string;
  }>;
  bookings: Array<{
    id: string;
    status: string;
    startDate: string;
    endDate: string;
    totalPrice: number;
    car?: { brand: string; model: string; licensePlate: string };
    customer?: { firstName: string; lastName: string };
  }>;
  total: number;
}

const CAR_STATUS_COLOR: Record<string, string> = {
  AVAILABLE: 'text-success bg-success/10 border-success/20',
  RENTED: 'text-primary bg-primary/10 border-primary/20',
  MAINTENANCE: 'text-warning bg-warning/10 border-warning/20',
  OUT_OF_SERVICE: 'text-danger bg-danger/10 border-danger/20',
};

const BOOKING_STATUS_COLOR: Record<string, string> = {
  REQUESTED: 'text-text-muted bg-surface-raised border-hairline',
  APPROVED: 'text-info bg-info/10 border-info/20',
  ACTIVE: 'text-success bg-success/10 border-success/20',
  OVERDUE: 'text-warning bg-warning/10 border-warning/20',
  COMPLETED: 'text-text-faint bg-surface border-hairline',
  CANCELLED: 'text-danger bg-danger/10 border-danger/20',
};

const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'cars', label: 'Fleet' },
  { id: 'customers', label: 'Clients' },
  { id: 'bookings', label: 'Bookings' },
];

export default function SearchPage() {
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const router = useRouter();
  const { showToast } = useToast();
  const [activeCategory, setActiveCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  const performSearch = useCallback(async (q: string) => {
    if (!q.trim() || q.trim().length < 2) {
      setResults(null);
      return;
    }
    setIsSearching(true);
    try {
      const res = await api.get(`/search?q=${encodeURIComponent(q.trim())}`);
      setResults(res.data);
    } catch (err: any) {
      showToast('danger', 'Search Failed', 'Please try again.');
      setResults(null);
    } finally {
      setIsSearching(false);
    }
  }, [showToast]);

  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => performSearch(val), 400);
  };

  // Opened from the search box in the menu: /dashboard/search?q=…
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('q');
    if (asked) {
      setQuery(asked);
      void performSearch(asked);
    }
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [performSearch]);

  // Compute displayed results based on activeCategory
  const displayedCars = (activeCategory === 'all' || activeCategory === 'cars') ? (results?.cars ?? []) : [];
  const displayedCustomers = (activeCategory === 'all' || activeCategory === 'customers') ? (results?.customers ?? []) : [];
  const displayedBookings = (activeCategory === 'all' || activeCategory === 'bookings') ? (results?.bookings ?? []) : [];
  const totalShown = displayedCars.length + displayedCustomers.length + displayedBookings.length;

  return (
    <div className="space-y-8 animate-in fade-in duration-700 pb-20 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">
          {t('searchEngine')}
        </h1>
        <p className="text-sm text-text-muted">
          {t('searchAcrossFleet')}
        </p>
      </div>

      {/* Search Input */}
      <div className="relative group">
        <div className="absolute inset-y-0 start-5 flex items-center pointer-events-none">
          {isSearching
            ? <Loader2 className="w-4 h-4 text-primary animate-spin" />
            : <Search className="w-4 h-4 text-text-faint group-focus-within:text-primary transition-colors" />
          }
        </div>
        <input
          className="w-full h-14 ps-12 pe-12 bg-surface border border-hairline rounded-2xl text-sm font-medium text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
          placeholder={t('searchByNamePlateId')}
          value={query}
          onChange={handleQueryChange}
          autoFocus
        />
        {query && (
          <button
            className="absolute inset-y-0 end-5 flex items-center text-text-faint hover:text-foreground transition-colors"
            onClick={() => { setQuery(''); setResults(null); }}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Category Filter */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setActiveCategory(cat.id)}
            className={cn(
              'px-4 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap border',
              activeCategory === cat.id
                ? 'bg-primary text-primary-foreground border-transparent'
                : 'bg-surface text-text-muted border-hairline hover:text-foreground'
            )}
          >
            {tx(cat.label)}
          </button>
        ))}
      </div>

      {/* Results */}
      {!query || query.length < 2 ? (
        <Card className="flex flex-col items-center gap-4 py-16 text-center">
          <AgencyImage slot="empty" alt="" ratio="1 / 1" rounded="rounded-2xl" className="w-20" />
          <div>
            <p className="text-sm font-medium text-text-muted">{t('typeAtLeastTwoChars')}</p>
            <p className="mt-1 text-xs text-text-faint">{t('searchesCarsCustomers')}</p>
          </div>
        </Card>
      ) : isSearching ? (
        <div className="py-20 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
        </div>
      ) : totalShown === 0 ? (
        <EmptyState
          icon={SearchX}
          title={t('noMatchesFound')}
          description={tx('Check the spelling, or search a name, a phone number or a plate.')}
          action={
            <Button variant="outline" size="sm" onClick={() => { setQuery(''); setResults(null); }}>
              {t('clearSearch')}
            </Button>
          }
        />
      ) : (
        <div className="space-y-8">
          {/* Summary */}
          <div className="flex items-center justify-between px-1">
            <span className="eyebrow">
              {totalShown} {totalShown !== 1 ? t('results') : t('result')} {tx("for \"")}{query}&rdquo;
            </span>
          </div>

          {/* Cars section */}
          {displayedCars.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <Car className="w-4 h-4 text-text-muted" />
                <h2 className="text-sm font-semibold text-foreground">{t('fleetSection')}</h2>
                <div className="flex-1 h-px bg-hairline" />
                <span className="text-xs font-mono tabular text-text-faint">{displayedCars.length}</span>
              </div>
              {displayedCars.map((car) => (
                <Card
                  key={car.id}
                  className="group cursor-pointer hover:border-primary/30 transition-all duration-300"
                  onClick={() => router.push(`/dashboard/fleet/${car.id}`)}
                >
                  <div className="flex items-center gap-4">
                    <div className="w-20 shrink-0">
                      <CarPhoto alt={`${car.brand} ${car.model}`} rounded="rounded-lg" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 dir="auto" className="text-sm font-medium text-foreground truncate">{car.brand} {car.model}</h3>
                        <Badge variant="outline" className={CAR_STATUS_COLOR[car.status] || 'text-text-muted bg-surface border-hairline'}>
                          {tx(CAR_STATUS_LABEL[car.status as CarStatus] ?? car.status)}
                        </Badge>
                      </div>
                      <p className="text-xs text-text-muted mt-0.5">
                        <span className="font-mono tabular">{car.licensePlate}</span> · <span className="font-mono tabular">{count(car.pricePerDay)}</span> {tx("MAD/day")}
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* Customers section */}
          {displayedCustomers.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <Users className="w-4 h-4 text-text-muted" />
                <h2 className="text-sm font-semibold text-foreground">{t('clientsSection')}</h2>
                <div className="flex-1 h-px bg-hairline" />
                <span className="text-xs font-mono tabular text-text-faint">{displayedCustomers.length}</span>
              </div>
              {displayedCustomers.map((customer) => (
                <Card
                  key={customer.id}
                  className="group cursor-pointer hover:border-primary/30 transition-all duration-300"
                  onClick={() => router.push(`/dashboard/customers/${customer.id}`)}
                >
                  <div className="flex items-center gap-4">
                    <Avatar name={`${customer.firstName} ${customer.lastName}`} size={44} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 dir="auto" className="text-sm font-medium text-foreground truncate">
                          {customer.firstName} {customer.lastName}
                        </h3>
                        {customer.status === 'BLACKLISTED' && (
                          <Badge variant="destructive">{t('blacklisted')}</Badge>
                        )}
                      </div>
                      <p className="text-xs text-text-muted mt-0.5">
                        <bdi dir="ltr">{customer.phone}</bdi> · <span className="font-mono tabular">{hasIdNumber(customer) ? customer.identityNumber : tx('ID number missing')}</span>
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* Bookings section */}
          {displayedBookings.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <Calendar className="w-4 h-4 text-text-muted" />
                <h2 className="text-sm font-semibold text-foreground">{t('bookingsSection')}</h2>
                <div className="flex-1 h-px bg-hairline" />
                <span className="text-xs font-mono tabular text-text-faint">{displayedBookings.length}</span>
              </div>
              {displayedBookings.map((booking) => (
                <Card
                  key={booking.id}
                  className="group cursor-pointer hover:border-primary/30 transition-all duration-300"
                  onClick={() => router.push('/dashboard/bookings')}
                >
                  <div className="flex items-center gap-4">
                    <Avatar
                      name={booking.customer ? `${booking.customer.firstName} ${booking.customer.lastName}` : undefined}
                      size={44}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 dir="auto" className="text-sm font-medium text-foreground font-mono tabular truncate">
                          {booking.id.slice(0, 8).toUpperCase()}
                        </h3>
                        <Badge variant="outline" className={BOOKING_STATUS_COLOR[booking.status] || 'text-text-muted bg-surface border-hairline'}>
                          {booking.status.toLowerCase()}
                        </Badge>
                      </div>
                      <p dir="auto" className="text-xs text-text-muted mt-0.5 truncate">
                        {booking.customer ? `${booking.customer.firstName} ${booking.customer.lastName}` : t('unknown')} •&nbsp;
                        {booking.car ? `${booking.car.brand} ${booking.car.model}` : t('notApplicable')} •&nbsp;
                        <span className="font-mono tabular">{count(booking.totalPrice)}</span> {t('madCurrency')}
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
