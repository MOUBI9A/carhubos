"use client";

import { useTranslations } from 'next-intl';
import React, { useMemo, useState } from 'react';
import { useToast } from '@/lib/contexts/ToastContext';
import {
  Search,
  Car,
  ShieldCheck,
  Zap,
  Users,
  BarChart3,
  Plus,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
  SearchX,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Combobox } from '@/components/ui/Combobox';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { Badge } from '@/components/ui/badge';
import { Skeleton, SkeletonCard } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { useHubDiscover, useListOnHub, useMyHubListings, type HubListing } from './useHub';
import { useFleet } from '../fleet/useFleet';
import { useTx } from '@/i18n/tx';
import { count } from '@/lib/numbers';

export default function HubPage() {
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'marketplace' | 'my-fleet'>('marketplace');
  const [isListingModalOpen, setIsListingModalOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedCarId, setSelectedCarId] = useState('');
  const [newListingRate, setNewListingRate] = useState('');

  const { data: listings, isLoading, error, refetch } = useHubDiscover();
  const { data: fleet, isLoading: isFleetLoading } = useFleet();
  const listMutation = useListOnHub();
  const mine = useMyHubListings(activeTab === 'my-fleet');
  const [contact, setContact] = useState<HubListing | null>(null);

  // Idle (AVAILABLE) cars from this agency's own fleet — the only ones it makes
  // sense to release for B2B liquidity. This is a UX narrowing, not the source
  // of truth: the backend independently rejects a car that's already listed
  // (409) or that doesn't belong to this agency (404).
  const availableCars = useMemo(
    () => (fleet ?? []).filter((c) => c.status === 'AVAILABLE'),
    [fleet],
  );
  const carOptions = useMemo(
    () =>
      availableCars.map((c) => ({
        id: c.id,
        label: `${c.brand} ${c.model} (${c.year})`,
        sublabel: `${c.licensePlate} • ${count(c.pricePerDay)} ${tx('MAD/day')}`,
      })),
    [availableCars],
  );

  const filteredListings = useMemo(() => {
    if (!listings) return [];
    const q = query.trim().toLowerCase();
    if (!q) return listings;
    return listings.filter((l) =>
      `${l.car.brand} ${l.car.model} ${l.agency.name} ${l.agency.city}`
        .toLowerCase()
        .includes(q),
    );
  }, [listings, query]);

  // Real aggregates derived from the actual discover feed — no fabricated KPIs.
  const stats = useMemo(() => {
    const all = listings ?? [];
    const agencyCount = new Set(all.map((l) => l.agencyId)).size;
    const avgRate = all.length
      ? Math.round(all.reduce((s, l) => s + l.dailyRateB2B, 0) / all.length)
      : 0;
    const totalValue = all.reduce((s, l) => s + l.dailyRateB2B, 0);
    return { activeListings: all.length, agencyCount, avgRate, totalValue };
  }, [listings]);

  const closeListingModal = () => {
    setIsListingModalOpen(false);
    setSelectedCarId('');
    setNewListingRate('');
  };

  const handleListVehicle = () => {
    if (!selectedCarId) {
      showToast('danger', 'Vehicle required', 'Select which car to release on the hub.');
      return;
    }
    const rate = Number(newListingRate);
    if (!newListingRate || !Number.isFinite(rate) || rate <= 0) {
      showToast('danger', 'Input Required', 'Please enter a valid daily rate');
      return;
    }
    listMutation.mutate(
      { carId: selectedCarId, b2bRate: rate },
      {
        onSuccess: () => {
          closeListingModal();
          showToast('success', tx('Your car is offered'), tx('Other agencies can see it now.'));
        },
        onError: (err: any) => {
          const msg = err?.response?.data?.message || 'Failed to list vehicle on the hub';
          showToast('danger', 'Listing failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
        },
      },
    );
  };


  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 animate-in fade-in duration-500">
        <div className="w-20 h-20 rounded-3xl bg-danger/10 flex items-center justify-center border border-danger/20">
          <AlertTriangle className="w-8 h-8 text-danger" />
        </div>
        <div className="text-center">
          <p className="text-base font-semibold text-foreground">{tx("This page could not be loaded")}</p>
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
      {/* Header section */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">
            {t('hubMarketplace')}
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            {tx("Borrow a car from another agency, or lend one of yours")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={() => setIsListingModalOpen(true)}>
            <Plus className="w-4 h-4 me-2" />
            {tx("Offer a car")}
          </Button>
        </div>
      </header>

      {/* Stats row — real aggregates over the discover feed */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[
            { label: 'Cars offered', value: count(stats.activeListings), icon: Car },
            { label: 'Agencies', value: count(stats.agencyCount), icon: Users },
            { label: 'Average price per day', value: count(stats.avgRate), unit: 'MAD', icon: BarChart3 },
            { label: 'All cars, per day', value: count(stats.totalValue), unit: 'MAD', icon: Zap },
          ].map((stat, i) => (
            <Card key={i}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="eyebrow">{tx(stat.label)}</p>
                  <p className="mt-1 text-2xl font-semibold text-foreground font-mono tabular">
                    {stat.value}
                    {stat.unit && <span className="ms-1 text-xs font-normal text-text-faint">{stat.unit}</span>}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-surface-raised border border-hairline flex items-center justify-center text-text-muted shrink-0">
                  <stat.icon className="w-5 h-5" />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-surface rounded-2xl w-fit border border-hairline">
        <button
          onClick={() => setActiveTab('marketplace')}
          className={cn(
            "px-5 py-2 rounded-xl text-xs font-medium transition-all",
            activeTab === 'marketplace' ? "bg-primary text-primary-foreground" : "text-text-muted hover:text-foreground"
          )}
        >
          {tx("From other agencies")}
        </button>
        <button
          onClick={() => setActiveTab('my-fleet')}
          className={cn(
            "px-5 py-2 rounded-xl text-xs font-medium transition-all",
            activeTab === 'my-fleet' ? "bg-primary text-primary-foreground" : "text-text-muted hover:text-foreground"
          )}
        >
          {tx("My offers")}
        </button>
      </div>

      {activeTab === 'my-fleet' ? (
        mine.isPending ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : (mine.data?.length ?? 0) === 0 ? (
          <EmptyState icon={Car} title={tx('No cars offered yet')} description={tx('Offer a car that is free, so other agencies can rent it from you.')} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            {mine.data?.map((listing) => (
              <Card key={listing.id} padding="none" className="overflow-hidden">
                <CarPhoto
                  src={listing.car.imageUrl}
                  alt={`${listing.car.brand} ${listing.car.model}`}
                  plate={listing.car.licensePlate}
                  price={`${count(listing.dailyRateB2B)} MAD`}
                  rounded="rounded-none"
                />
                <div className="flex items-center justify-between gap-2 p-5">
                  <h3 dir="auto" className="truncate font-semibold tracking-tight text-foreground">{listing.car.brand} {listing.car.model}</h3>
                  <Badge variant="outline" className="shrink-0">
                    <span className={cn('me-1 w-1.5 h-1.5 rounded-full', listing.car.status === 'AVAILABLE' ? 'bg-success' : 'bg-warning')} />
                    {tx(listing.car.status === 'AVAILABLE' ? 'Free' : 'Not free now')}
                  </Badge>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-6">
          <div className="relative">
            <Search className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-faint pointer-events-none" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tx("Search by car, agency or city…")}
              className="w-full bg-surface border border-hairline rounded-2xl ps-11 pe-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
            />
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          ) : (listings?.length ?? 0) === 0 ? (
            <EmptyState
              icon={Car}
              title={tx("No cars offered yet")}
              description={tx("When another agency offers a car, it shows here. You can also offer one of yours.")}
            />
          ) : filteredListings.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={tx("Nothing found")}
              description={tx("Try another car, agency or city.")}
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery('')}>
                  {tx("Clear search")}
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
              {filteredListings.map((listing, i) => (
                <motion.div
                  key={listing.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                >
                  <Card padding="none" className="group h-full overflow-hidden">
                    <CarPhoto
                      src={listing.car.imageUrl}
                      alt={`${listing.car.brand} ${listing.car.model}`}
                      plate={listing.car.licensePlate}
                      price={`${count(listing.dailyRateB2B)} ${tx('MAD/day')}`}
                      rounded="rounded-none"
                    />
                    <div className="p-5 space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="eyebrow">{listing.car.year}</p>
                          <h3 dir="auto" className="mt-0.5 truncate font-semibold tracking-tight text-foreground">
                            {listing.car.brand} {listing.car.model}
                          </h3>
                        </div>
                        <Badge variant="outline" className="shrink-0">
                          <span className="me-1 w-1.5 h-1.5 rounded-full bg-success" />
                          {tx("Free")}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2 border-t border-hairline pt-4">
                        <div className="w-8 h-8 rounded-full bg-surface-raised border border-hairline flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-4 h-4 text-text-muted" />
                        </div>
                        <div className="min-w-0">
                          <p dir="auto" className="truncate text-xs font-medium text-foreground">{listing.agency.name}</p>
                          <p dir="auto" className="truncate text-xs text-text-faint">{listing.agency.city}</p>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <Button size="sm" className="flex-1 group/btn" onClick={() => setContact(listing)}>
                          {tx("Contact")}
                          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover/btn:translate-x-1" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* List on Hub Modal */}
      <Modal
        isOpen={isListingModalOpen}
        onClose={closeListingModal}
        title={tx("Offer a car")}
        description={tx("Other agencies can rent it from you")}
        size="lg"
      >
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="eyebrow px-1">{tx("Choose the car")}</label>
              <Combobox
                options={carOptions}
                value={selectedCarId}
                onChange={setSelectedCarId}
                placeholder={isFleetLoading ? tx("Loading vehicles…") : tx("Select vehicle...")}
                emptyText={
                  isFleetLoading
                    ? tx("Loading vehicles…")
                    : tx("No available vehicles — everything is rented, in maintenance, or out of service")
                }
                icon={<Car className="w-4 h-4" />}
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="hub-page-1" className="eyebrow px-1">{tx("Price per day for agencies (MAD)")}</label>
              <input id="hub-page-1"
                placeholder={tx("For example 300")}
                type="number"
                value={newListingRate}
                onChange={(e) => setNewListingRate(e.target.value)}
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
              />
            </div>
          </div>


          <div className="flex justify-end gap-3 pt-4">
            <Button variant="ghost" onClick={closeListingModal}>{tx("Cancel")}</Button>
            <Button className="px-10" onClick={handleListVehicle} isLoading={listMutation.isPending}>
              {tx("Offer this car")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={contact !== null}
        onClose={() => setContact(null)}
        title={contact?.agency.name ?? ''}
        description={contact ? `${contact.car.brand} ${contact.car.model} · ${contact.agency.city}` : undefined}
      >
        {contact && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-hairline bg-surface-raised p-4">
              <p className="text-xs text-text-muted">{tx('Phone')}</p>
              {contact.agency.businessPhone ? (
                <a href={`tel:${contact.agency.businessPhone}`} className="mt-1 block font-mono tabular text-lg text-foreground hover:text-primary" dir="ltr">
                  {contact.agency.businessPhone}
                </a>
              ) : (
                <p className="mt-1 text-sm text-foreground">{tx('This agency has not added a phone number yet.')}</p>
              )}
            </div>
            <p className="text-sm text-text-muted">{tx('Agree on the days and the handover together. The price is')} {count(contact.dailyRateB2B)} MAD / {tx('day')}.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
