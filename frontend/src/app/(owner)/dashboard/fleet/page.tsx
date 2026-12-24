"use client";

import { useTranslations } from 'next-intl';
import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { CarPhoto, AgencyImage } from '@/components/ui/AgencyImage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { SkeletonCard, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  AlertTriangle,
  Plus,
  Search,
  RefreshCw,
  ShieldCheck,
  SearchX,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
import { useFleet } from './useFleet';
import {
  CAR_STATUSES,
  CAR_STATUS_LABEL,
  STATUS_STYLES,
  HEALTH_STYLES,
  complianceScore,
  complianceHealth,
  type CarStatus,
} from './types';
import { useTx } from '@/i18n/tx';
import { Can } from '@/components/Can';
import { useAuth } from '@/lib/contexts/AuthContext';

const INITIAL_FORM = {
  brand: '',
  model: '',
  year: String(new Date().getFullYear()),
  licensePlate: '',
  imageUrl: '',
  pricePerDay: '',
  fuelType: 'DIESEL',
  gearbox: 'MANUAL',
};

export default function CarsPage() {
  const { can } = useAuth();
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const { showToast } = useToast();
  const { data: cars, isLoading, error, refetch } = useFleet();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CarStatus | 'ALL'>('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // "Add" buttons on other pages open the window here.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('add') === '1') setIsAddModalOpen(true);
  }, []);
  const [form, setForm] = useState(INITIAL_FORM);

  const setField = (key: keyof typeof INITIAL_FORM) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const filtered = useMemo(() => {
    if (!cars) return [];
    const q = query.trim().toLowerCase();
    return cars.filter((car) => {
      if (statusFilter !== 'ALL' && car.status !== statusFilter) return false;
      if (!q) return true;
      return `${car.brand} ${car.model} ${car.licensePlate}`
        .toLowerCase()
        .includes(q);
    });
  }, [cars, query, statusFilter]);

  const [page, setPage] = useState(1);
  const PAGE_SIZE = 12;

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [query, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginatedCars = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const stats = useMemo(() => {
    const counts = { total: 0, AVAILABLE: 0, RENTED: 0, MAINTENANCE: 0, OUT_OF_SERVICE: 0 };
    for (const car of cars ?? []) {
      counts.total++;
      counts[car.status] = (counts[car.status] ?? 0) + 1;
    }
    return counts;
  }, [cars]);

  const closeAddModal = () => {
    setIsAddModalOpen(false);
    setForm(INITIAL_FORM);
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    const year = parseInt(form.year, 10);
    const pricePerDay = parseFloat(form.pricePerDay);

    if (!form.brand.trim() || !form.model.trim() || !form.licensePlate.trim()) {
      showToast('danger', 'Missing Fields', 'Brand, model and license plate are required.');
      return;
    }
    if (!Number.isInteger(year) || year < 1900 || year > new Date().getFullYear() + 1) {
      showToast('danger', 'Invalid Year', 'Enter a valid manufacturing year.');
      return;
    }
    if (!Number.isFinite(pricePerDay) || pricePerDay <= 0) {
      showToast('danger', 'Invalid Rate', 'Enter a daily rate greater than 0.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.post('/cars', {
        brand: form.brand.trim(),
        model: form.model.trim(),
        year,
        licensePlate: form.licensePlate.trim().toUpperCase(),
        imageUrl: form.imageUrl.trim() || undefined,
        pricePerDay,
        fuelType: form.fuelType,
        gearbox: form.gearbox,
      });
      closeAddModal();
      showToast('success', tx('Car added'), `${form.brand} ${form.model}`);
      refetch();
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to register vehicle';
      showToast('danger', 'Registration Failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Error state ────────────────────────────────────────────────
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 animate-in fade-in duration-500">
        <div className="w-20 h-20 rounded-3xl bg-danger/10 flex items-center justify-center border border-danger/20">
          <AlertTriangle className="w-8 h-8 text-danger" />
        </div>
        <div className="text-center">
          <p className="text-base font-semibold text-foreground">{tx("Connection problem")}</p>
          <p className="text-sm text-text-muted mt-2 max-w-sm">{error}</p>
        </div>
        <Button variant="outline" onClick={refetch}>
          <RefreshCw className="w-4 h-4 me-2" /> {tx("Try again")}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      {/* ═══════ Header ═══════ */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">{t('fleet')}</h1>
          <p className="mt-1.5 text-sm text-text-muted">
            {tx("Every car, its status and its papers")}
          </p>
        </div>
        <Can right="fleet.manage"><Button onClick={() => setIsAddModalOpen(true)}>
          <Plus className="w-4 h-4 me-2" />
          {tx("Add car")}
        </Button></Can>
      </header>

      {/* ═══════ Stats strip ═══════ */}
      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div role="group" aria-label={tx('Show only')} className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {(['ALL', ...CAR_STATUSES] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={statusFilter === s}
              onClick={() => setStatusFilter(statusFilter === s ? 'ALL' : s)}
              className={cn(
                'rounded-2xl border bg-surface p-4 text-start transition-colors hover:border-primary/50',
                s === 'ALL' && 'col-span-2 md:col-span-1',
                statusFilter === s ? 'border-primary ring-1 ring-primary' : 'border-hairline',
              )}
            >
              <span className="block text-2xl font-semibold tabular text-foreground">{s === 'ALL' ? stats.total : stats[s]}</span>
              <span className="mt-1 flex items-center gap-2 text-sm text-text-muted">
                {s !== 'ALL' && <span className={cn('h-2 w-2 rounded-full', STATUS_STYLES[s].dot)} />}
                {s === 'ALL' ? tx('All cars') : tx(CAR_STATUS_LABEL[s])}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* ═══════ Search + filters ═══════ */}
      <div>
        <div className="relative max-w-xl">
          <Search className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-faint pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tx("Search by brand, model or plate...")}
            className="w-full bg-surface border border-hairline rounded-2xl ps-11 pe-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
          />
        </div>
      </div>

      {/* ═══════ Fleet grid ═══════ */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : (cars?.length ?? 0) === 0 ? (
        <Card className="flex flex-col items-center gap-5 py-14 text-center">
          <AgencyImage slot="empty" alt="" ratio="1 / 1" rounded="rounded-2xl" className="w-20" />
          <div>
            <p className="font-medium text-foreground">{tx("No cars yet")}</p>
            <p className="mx-auto mt-1 max-w-xs text-sm text-text-muted">
              {tx("Add your first car to start taking bookings.")}
            </p>
          </div>
          <Can right="fleet.manage"><Button onClick={() => setIsAddModalOpen(true)}>
            <Plus className="w-4 h-4 me-2" />
            {tx("Add your first car")}
          </Button></Can>
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={tx("Nothing found")}
          description={tx("No car matches your search.")}
          action={
            <Button variant="outline" size="sm" onClick={() => { setQuery(''); setStatusFilter('ALL'); }}>
              {tx("Clear filters")}
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {paginatedCars.map((car) => {
              const score = complianceScore(car.documents);
              const health = complianceHealth(score);
              const statusStyle = STATUS_STYLES[car.status];
              return (
                <Link key={car.id} href={`/dashboard/fleet/${car.id}`}>
                  <Card padding="none" className="group h-full cursor-pointer overflow-hidden">
                    <CarPhoto
                      src={car.imageUrl}
                      alt={`${car.brand} ${car.model}`}
                      plate={car.licensePlate}
                      price={`${car.pricePerDay.toLocaleString()} MAD / ${tx('day')}`}
                      rounded="rounded-none"
                    />
                    <div className="space-y-4 p-5">
                      <div>
                          <h3 className="truncate font-semibold tracking-tight text-foreground">
                            {car.brand} {car.model}
                          </h3>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <p className="text-xs text-text-muted">
                            <span className="font-mono tabular">{car.year}</span> ·{' '}
                            <span className="font-mono tabular">{car.mileage.toLocaleString()}</span> km
                          </p>
                        <Badge
                          variant={car.status === 'AVAILABLE' ? 'outline' : car.status === 'OUT_OF_SERVICE' ? 'destructive' : 'secondary'}
                          className="shrink-0"
                        >
                          <span className={cn('me-1 w-1.5 h-1.5 rounded-full', statusStyle.dot)} />
                          {tx(CAR_STATUS_LABEL[car.status])}
                        </Badge>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-hairline pt-3 text-sm">
                        <span className={cn('flex items-center gap-1.5', health === 'success' ? 'text-success' : HEALTH_STYLES[health].text)}>
                          {score === 100 && car.documents.length > 0 ? <ShieldCheck className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                          {car.documents.length === 0 ? tx('No papers') : score === 100 ? tx('Papers are valid') : tx('Papers to renew')}
                        </span>
                        {can('finance.view') && car.currentRoi !== 0 && (
                          <span className="text-text-muted" title={tx('What is left after repairs, for each 100 dirhams earned')}>
                            {tx('margin')} {Math.round(car.currentRoi)}%
                          </span>
                        )}
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>

          {/* Pagination controls */}
          {filtered.length > PAGE_SIZE && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-hairline pt-6">
              <p className="text-xs text-text-muted">
                <span className="font-semibold text-foreground">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)}</span> / {filtered.length} {tx('cars')}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="gap-1 text-xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>{tx("Previous")}</span>
                </Button>
                <span className="text-xs font-mono px-3 py-1 bg-surface-elevated border border-hairline rounded-lg">
                  {tx("Page")} {page} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="gap-1 text-xs"
                >
                  <span>{tx("Next")}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════ Add Vehicle Modal ═══════ */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={closeAddModal}
        title={tx("Add car")}
        description={tx("Add a car to your fleet")}
      >
        <form onSubmit={handleAddVehicle} className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <p className="eyebrow px-1">{tx("Brand *")}</p>
              <input
                value={form.brand}
                onChange={setField('brand')}
                placeholder="Dacia"
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
              />
            </div>
            <div className="space-y-1.5">
              <p className="eyebrow px-1">{tx("Model *")}</p>
              <input
                value={form.model}
                onChange={setField('model')}
                placeholder="Logan"
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
              />
            </div>
            <div className="space-y-1.5">
              <p className="eyebrow px-1">{tx("Year *")}</p>
              <input
                value={form.year}
                onChange={setField('year')}
                type="number"
                min={1900}
                max={new Date().getFullYear() + 1}
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-all"
              />
            </div>
            <div className="space-y-1.5">
              <p className="eyebrow px-1">{tx("License plate *")}</p>
              <input
                value={form.licensePlate}
                onChange={setField('licensePlate')}
                placeholder="12345-A-1"
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <p className="eyebrow px-1">{tx("Price (MAD/day) *")}</p>
              <input
                value={form.pricePerDay}
                onChange={setField('pricePerDay')}
                type="number"
                min={0}
                step="0.01"
                placeholder="350"
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
              />
            </div>
            <div className="space-y-1.5">
              <p className="eyebrow px-1">{tx("Fuel")}</p>
              <select
                value={form.fuelType}
                onChange={setField('fuelType')}
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none appearance-none focus:border-primary transition-all"
              >
                <option value="DIESEL">{tx("Diesel")}</option>
                <option value="PETROL">{tx("Petrol")}</option>
                <option value="HYBRID">{tx("Hybrid")}</option>
                <option value="ELECTRIC">{tx("Electric")}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <p className="eyebrow px-1">{tx("Gearbox")}</p>
              <select
                value={form.gearbox}
                onChange={setField('gearbox')}
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none appearance-none focus:border-primary transition-all"
              >
                <option value="MANUAL">{tx("Manual")}</option>
                <option value="AUTOMATIC">{tx("Automatic")}</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="eyebrow px-1">{tx("Photo link")} <span className="text-text-faint normal-case tracking-normal">{tx("(optional)")}</span></p>
            <input
              value={form.imageUrl}
              onChange={setField('imageUrl')}
              type="url"
              placeholder="https://.../vehicle-photo.jpg"
              className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
            />
            <p className="px-1 text-xs text-text-muted">{tx("Paste a public photo link, or leave it empty.")}</p>
          </div>

          <div className="flex gap-4">
            <Button type="button" variant="outline" className="flex-1 py-4" onClick={closeAddModal} disabled={isSubmitting}>
              {tx("Cancel")}
            </Button>
            <Button type="submit" className="flex-1 py-4" isLoading={isSubmitting}>
              {isSubmitting ? tx("Registering...") : tx("Register vehicle")}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
