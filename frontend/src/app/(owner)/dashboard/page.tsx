"use client";

import { useTranslations, useFormatter } from 'next-intl';
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { 
  TrendingUp, 
  Users, 
  Car, 
  AlertTriangle, 
  Clock, 
  CheckCircle2,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  Wallet,
  Zap,
  Activity,
  Plus,
  QrCode,
  DollarSign,
  ArrowRight,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Wrench,
  Eye,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/contexts/ToastContext';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useCommandCentre, commandCentreKeys } from './useCommandCentre';
import api from '@/lib/api';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Combobox } from '@/components/ui/Combobox';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Skeleton, SkeletonCard, SkeletonRows } from '@/components/ui/Skeleton';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/badge';
import { SrDataTable } from '@/components/ui/SrDataTable';
import { useCustomerRisk } from './useCustomerRisk';
import { RiskAssessmentPanel } from './components/RiskAssessmentPanel';
import { AutomotiveOperationalPulse } from './components/AutomotiveOperationalPulse';
import { useTx } from '@/i18n/tx';

const PAPER_WORD: Record<string, string> = {
  INSURANCE: 'Insurance',
  'TECHNICAL INSPECTION': 'Technical inspection',
  VIGNETTE: 'Tax sticker',
  'CARTE GRISE': 'Registration card',
};

const ACTIVITY_TEXT: Record<string, string> = {
  'New Booking': 'New booking created',
  'Booking Status Changed': 'Booking updated',
  'Car Added': 'Car added',
  'Car Updated': 'Car updated',
  'Price Updated': 'Price updated',
  'Car Removed': 'Car removed',
};

export default function OwnerDashboard() {
  const t = useTranslations('ownerPages');
  const tx = useTx();
  // Locale-aware number formatting (next-intl) — not the browser's locale. Matters
  // most in the SR data table, which a screen reader reads verbatim.
  const format = useFormatter();
  const { showToast } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useCommandCentre();
  const { user } = useAuth();
  const [showFirstRunBanner, setShowFirstRunBanner] = useState(true);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [isGuardianModalOpen, setIsGuardianModalOpen] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<any>(null);
  const [selectedCarId, setSelectedCarId] = useState('');
  const [bookingPrice, setBookingPrice] = useState(0);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [walkIn, setWalkIn] = useState({ firstName: '', lastName: '', phone: '', identityNumber: '' });
  const [overrideReason, setOverrideReason] = useState('');
  // Customers registered from within the modal (kept locally so the
  // dashboard doesn't have to refetch mid-flow).
  const [localCustomers, setLocalCustomers] = useState<Array<{ id: string; label: string; phone: string }>>([]);

  // Pillar 6: live cross-agency risk assessment for the selected renter.
  const risk = useCustomerRisk(isBookingModalOpen && selectedCustomerId ? selectedCustomerId : null);

  const customerOptions = React.useMemo(() => {
    const seen = new Set<string>();
    return [...localCustomers, ...(data?.customers ?? [])].filter((c) => {
      if (seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    });
  }, [localCustomers, data?.customers]);

  const handleCarSelect = (carId: string) => {
    setSelectedCarId(carId);
    const car = data?.availableCars.find((c) => c.id === carId);
    setBookingPrice(car?.pricePerDay || 0);
  };

  const closeBookingModal = () => {
    setIsBookingModalOpen(false);
    setIsRegisterOpen(false);
    setSelectedCustomerId('');
    setSelectedCarId('');
    setBookingPrice(0);
    setOverrideReason('');
    setWalkIn({ firstName: '', lastName: '', phone: '', identityNumber: '' });
  };

  const handleQuickRegister = async () => {
    const { firstName, lastName, phone, identityNumber } = walkIn;
    if (!firstName.trim() || !lastName.trim() || !phone.trim() || !identityNumber.trim()) {
      showToast('danger','Missing Fields', 'Name, phone and CIN/ID number are required to register a walk-in.');
      return;
    }
    setIsRegistering(true);
    try {
      const res = await api.post('/customers', {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim(),
        identityType: 'CIN',
        identityNumber: identityNumber.trim(),
      });
      const created = {
        id: res.data.id,
        label: `${res.data.firstName} ${res.data.lastName}`,
        phone: res.data.phone,
      };
      setLocalCustomers((prev) => [created, ...prev]);
      setSelectedCustomerId(created.id);
      setIsRegisterOpen(false);
      setWalkIn({ firstName: '', lastName: '', phone: '', identityNumber: '' });
      showToast('success', tx('Client added'), created.label);
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to register customer';
      showToast('danger','Registration Failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
    } finally {
      setIsRegistering(false);
    }
  };

  // The modal stays open with the entered data while the request is in flight
  // (the submit button shows a loading state) and only closes on SUCCESS — so a
  // failed booking keeps everything the user typed instead of discarding it.
  const bookingMutation = useMutation({
    mutationFn: (payload: {
      carId: string; customerId: string; startDate: string; endDate: string; overrideReason?: string;
    }) => api.post('/bookings', payload),
    onSuccess: () => {
      closeBookingModal();
      showToast('success', tx('Booking saved'), tx('You find it in the calendar.'));
      queryClient.invalidateQueries({ queryKey: commandCentreKeys.all });
    },
    onError: (err: any) => {
      // Leave the modal open with the form data intact so the user can correct
      // and retry without re-entering everything.
      const msg = err?.response?.data?.message || 'Failed to create booking';
      showToast('danger', 'Booking Failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
      // Resync in case the server partially applied or state drifted.
      queryClient.invalidateQueries({ queryKey: commandCentreKeys.all });
    },
  });

  const handleNewBooking = (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const formData = new FormData(form);

    const startDate = formData.get('startDate') as string;
    const endDate = formData.get('endDate') as string;

    if (!selectedCarId || !startDate || !endDate) {
      showToast('danger','Missing Fields', 'Please fill in all required fields.');
      return;
    }
    if (!selectedCustomerId) {
      showToast('danger','Customer Required', 'Select a customer, or register the walk-in with the + Walk-in option.');
      return;
    }
    if (new Date(startDate) >= new Date(endDate)) {
      showToast('danger','Invalid Dates', 'The return date must be after the start date.');
      return;
    }
    // Pillar 6: a Trust Network hard-lock needs a manager override reason.
    if (risk.data?.blocked && !overrideReason.trim()) {
      showToast('danger', 'Renter Blocked', 'This renter is flagged on the Trust Network. Enter a manager override reason to proceed.');
      return;
    }

    const payload = {
      carId: selectedCarId,
      customerId: selectedCustomerId,
      startDate,
      endDate,
      ...(risk.data?.blocked && overrideReason.trim() ? { overrideReason: overrideReason.trim() } : {}),
    };
    bookingMutation.mutate(payload);
  };

  const openGuardianModal = (block: any) => {
    setSelectedBlock(block);
    setIsGuardianModalOpen(true);
  };

  // ── Loading State ──────────────────────────────────────────────
  // Skeleton mirrors the real layout so nothing jumps when data lands.
  if (isLoading) {
    return (
      <div className="space-y-8 pb-20 animate-in fade-in duration-500">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-3">
            <Skeleton className="w-64 h-9" />
            <Skeleton className="w-44 h-3" />
          </div>
          <Skeleton className="w-40 h-11 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-10">
            <Skeleton className="h-96 rounded-2xl" />
            <div className="glass rounded-2xl p-6">
              <SkeletonRows rows={4} />
            </div>
          </div>
          <div className="lg:col-span-4 space-y-8">
            <Skeleton className="h-64 rounded-2xl" />
            <Skeleton className="h-56 rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  // ── Error State ────────────────────────────────────────────────
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 animate-in fade-in duration-500">
        <div className="w-20 h-20 rounded-3xl bg-danger/10 flex items-center justify-center border border-danger/20">
          <AlertTriangle className="w-8 h-8 text-danger" />
        </div>
        <div className="text-center">
          <p className="text-base font-semibold tracking-tight text-foreground">{tx("Connection problem")}</p>
          <p className="text-xs text-text-muted mt-2 max-w-sm">{error}</p>
        </div>
        <Button variant="outline" onClick={refetch}><RefreshCw className="w-4 h-4 me-2" /> {tx("Try again")}</Button>
      </div>
    );
  }

  if (!data) return null;

  // Chart calculations
  const chartMax = Math.max(...data.dailyIntensity.map((d) => d.revenue), 1);
  const healthStatus = data.guardianBlocks.length === 0 ? 'Nominal' : 
    data.guardianBlocks.some(b => b.severity === 'danger') ? 'Critical' : 'Warning';
  const healthColor = healthStatus === 'Nominal' ? 'bg-success' : healthStatus === 'Critical' ? 'bg-danger' : 'bg-warning';

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20 text-foreground">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">{t('commandCenter')}</h1>
          <p className="mt-1.5 flex items-center gap-2 eyebrow">
            <span className={cn("w-1.5 h-1.5 rounded-full", healthColor)} />
            {user?.agencyName || 'CarHub'} · {data.guardianBlocks.length === 0 ? tx('All car papers are valid') : `${data.guardianBlocks.length} ${tx('to renew')}`}
          </p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" className="hidden sm:flex" onClick={() => router.push('/dashboard/finance')}>
            <Wallet className="w-4 h-4 me-2" />
            {tx("Finance")}
          </Button>
          <Button onClick={() => setIsBookingModalOpen(true)}>
            <Plus className="w-4 h-4 me-2" />
            {tx("New booking")}
          </Button>
        </div>
      </header>

      {/* ═══════ First-run onboarding completion banner ═══════ */}
      {showFirstRunBanner && data.activeRentals === 0 && (
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-surface to-surface-raised border border-primary/25 p-6 md:p-8 shadow-lg">
          <div className="absolute -top-12 -end-12 w-44 h-44 bg-primary/10 rounded-full blur-2xl pointer-events-none" />
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {tx("Workspace ready")}
                </span>
                
              </div>
              <h2 className="font-display text-xl md:text-2xl font-semibold text-foreground tracking-tight">
                Welcome to {user?.agencyName || 'Your Agency Workspace'}
              </h2>
              <p className="text-xs md:text-sm text-text-muted max-w-xl leading-relaxed">
                Your onboarding is complete and {data.fleet.total} vehicle{data.fleet.total > 1 ? 's are' : ' is'} loaded in your fleet ready for rental. Start by booking your first car, adding customers, or inviting front-desk agents.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                className="text-xs py-2 px-3.5 rounded-xl"
                onClick={() => setIsBookingModalOpen(true)}
              >
                <Plus className="w-3.5 h-3.5 me-1.5" />
                {tx("Create first booking")}
              </Button>
              <Button
                variant="outline"
                className="text-xs py-2 px-3 rounded-xl"
                onClick={() => {
                  setIsBookingModalOpen(true);
                  setIsRegisterOpen(true);
                }}
              >
                <Users className="w-3.5 h-3.5 me-1.5" />
                {tx("Add client")}
              </Button>
              <Button
                variant="outline"
                className="text-xs py-2 px-3 rounded-xl"
                onClick={() => router.push('/dashboard/fleet')}
              >
                <Car className="w-3.5 h-3.5 me-1.5" />
                {tx("Add car")}
              </Button>
              <Button
                variant="outline"
                className="text-xs py-2 px-3 rounded-xl"
                onClick={() => router.push('/dashboard/staff')}
              >
                {tx("Invite team")}
              </Button>
              <button
                type="button"
                onClick={() => setShowFirstRunBanner(false)}
                className="text-text-faint hover:text-foreground p-1.5 text-xs transition-colors"
                title="Dismiss"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════ Primary metrics ═══════ */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Net revenue MTD — the page's single brass hero figure */}
        <Card
          className="group cursor-pointer"
          onClick={() => router.push('/dashboard/finance')}
        >
          <div className="flex items-start justify-between">
            <p className="eyebrow">{tx("Revenue this month")}</p>
            <span className={cn("inline-flex items-center gap-1 text-xs font-medium", data.revenue.growth >= 0 ? "text-success" : "text-danger")}>
              {data.revenue.growth >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
              {Math.abs(data.revenue.growth)}%
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight">
            <span className="font-mono tabular metal-text"><AnimatedNumber value={data.revenue.mtd} /></span>
            <span className="ms-1.5 text-sm font-normal text-text-faint">MAD</span>
          </p>
          <p className="mt-1 text-xs text-text-muted">{tx("After refunds")}</p>
        </Card>

        {/* Fleet utilization */}
        <Card
          className="group cursor-pointer"
          onClick={() => router.push('/dashboard/fleet')}
        >
          <div className="flex items-start justify-between">
            <p className="eyebrow">{tx("Cars on rent")}</p>
            <span className="text-xs font-medium text-text-muted">
              <span className="font-mono tabular">{data.fleet.rented}/{data.fleet.total}</span> {tx("rented")}
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
            <span className="font-mono tabular"><AnimatedNumber value={data.utilization.percent} /></span>
            <span className="ms-1.5 text-sm font-normal text-text-faint">%</span>
          </p>
          <p className="mt-1 text-xs text-text-muted">{tx("Share of the fleet out with clients")}</p>
        </Card>

        {/* Guardian blocks */}
        <Card
          className="group cursor-pointer"
          onClick={() => {
            if (data.guardianBlocks.length > 0) {
              openGuardianModal(data.guardianBlocks[0]);
            } else {
              showToast('success', tx('All car papers are valid'), tx('Nothing urgent'));
            }
          }}
        >
          <div className="flex items-start justify-between">
            <p className="eyebrow">{tx("Car papers to renew")}</p>
            {data.guardianBlocks.length > 0 ? (
              <Badge variant="destructive">{tx("Urgent")}</Badge>
            ) : (
              <Badge variant="outline">{tx("All good")}</Badge>
            )}
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
            <span className="font-mono tabular"><AnimatedNumber value={data.guardianBlocks.length} /></span>
          </p>
          <p className="mt-1 text-xs text-text-muted">{tx("Insurance, inspection, tax sticker")}</p>
        </Card>

        {/* Refusal recoverable */}
        <Card
          className="group cursor-pointer"
          onClick={() => router.push('/dashboard/waitlist')}
        >
          <div className="flex items-start justify-between">
            <p className="eyebrow">{tx("Demand to win back")}</p>
            <span className="text-xs font-medium text-text-muted">
              <span className="font-mono tabular">{data.refusal.count}</span> {tx("waiting")}
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
            <span className="font-mono tabular"><AnimatedNumber value={data.refusal.recoverable} /></span>
            <span className="ms-1.5 text-sm font-normal text-text-faint">MAD</span>
          </p>
          <p className="mt-1 text-xs text-text-muted">{tx("Value of clients waiting for a car")}</p>
        </Card>
      </div>

      {/* ═══════ Automotive Workshop & Fleet Pulse ═══════ */}
      <AutomotiveOperationalPulse />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-10">
          {/* ═══════ Daily intensity chart ═══════ */}
          <figure>
          <Card className="h-96 flex flex-col justify-between">
            <CardHeader className="p-0">
               <div>
                  <CardTitle className="text-lg">{tx("Last 14 days")}</CardTitle>
                  <CardDescription>{tx("Revenue and bookings per day")}</CardDescription>
               </div>
               <div className="flex items-center gap-4 bg-surface p-2 rounded-lg border border-hairline" aria-hidden="true">
                  <div className="flex items-center gap-2">
                     <div className="w-2.5 h-2.5 rounded-full bg-primary" />
                     <span className="text-[11px] text-text-muted">{tx("Revenue")}</span>
                  </div>
                  <div className="flex items-center gap-2">
                     <div className="w-2.5 h-2.5 rounded-full bg-text-faint" />
                     <span className="text-[11px] text-text-muted">{tx("Bookings")}</span>
                  </div>
               </div>
            </CardHeader>
            {/* Screen-reader equivalent of the bar chart (the visual bars below are
                aria-hidden decorative; this table carries the actual figures). */}
            <SrDataTable
              caption="Daily revenue and bookings over the last 14 days"
              columns={['Day', 'Revenue (MAD)', 'Bookings']}
              rows={data.dailyIntensity.map((d) => [
                d.label,
                format.number(d.revenue),
                String(d.bookings),
              ])}
            />
            <div className="flex-1 min-h-0 flex items-stretch gap-1 sm:gap-2 pb-4 pt-10" aria-hidden="true">
               {data.dailyIntensity.map((day, i) => (
                 <div key={i} className="group/bar relative flex-1 min-w-0 h-full flex flex-col items-center justify-end">
                    {/* Tooltip */}
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 bg-surface-raised text-foreground border border-hairline text-[10px] px-3 py-2 rounded-lg opacity-0 group-hover/bar:opacity-100 group-active/bar:opacity-100 transition-all pointer-events-none z-10 scale-95 group-hover/bar:scale-100 group-active/bar:scale-100 whitespace-nowrap shadow-lg">
                       <p className="font-mono tabular text-primary">{format.number(day.revenue)} MAD</p>
                       <p className="text-text-muted">{day.bookings} booking{day.bookings !== 1 ? 's' : ''}</p>
                    </div>
                    {/* Booking count dot */}
                    {day.bookings > 0 && (
                      <div className="relative z-20 mb-1.5">
                        <div className="min-w-4 h-4 px-0.5 sm:min-w-5 sm:h-5 sm:px-1 rounded-full bg-surface-raised border border-hairline flex items-center justify-center text-[10px] font-mono tabular text-text-muted">
                          {day.bookings}
                        </div>
                      </div>
                    )}
                    {/* Revenue bar — violet series with a violet→transparent area fill */}
                    <div
                      className="w-full rounded-t-lg bg-gradient-to-t from-primary/80 to-primary/35 group-hover/bar:from-primary group-hover/bar:to-primary/60 transition-all duration-500"
                      style={{ height: `${chartMax > 0 ? Math.max((day.revenue / chartMax) * 100, day.bookings > 0 ? 5 : 0) : 0}%` }}
                    />
                 </div>
               ))}
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-hairline" aria-hidden="true">
               {data.dailyIntensity.map((day, i) => (
                 <span key={i} className="flex-1 text-center text-[10px] text-text-faint">{day.label.replace(/\s.*$/, '')}</span>
               ))}
            </div>
          </Card>
          </figure>

          {/* ═══════ Active compliance queue ═══════ */}
          <div className="space-y-6 pt-2">
            <CardHeader className="px-0">
               <CardTitle className="text-lg">{tx("Papers to renew")}</CardTitle>
               <CardDescription>{data.guardianBlocks.length} {tx('to renew')}</CardDescription>
            </CardHeader>

            {data.guardianBlocks.length === 0 ? (
              <Card className="py-12 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-success/10 flex items-center justify-center mb-4">
                  <ShieldCheck className="w-6 h-6 text-success" />
                </div>
                <p className="text-sm font-medium text-foreground">{tx("All car papers are valid")}</p>
                <p className="text-xs text-text-muted mt-1">{tx("All documents are valid and up to date")}</p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.guardianBlocks.slice(0, 6).map((block, i) => (
                  <div
                    key={block.id || i}
                    onClick={() => openGuardianModal(block)}
                    className={cn(
                      "p-5 glass rounded-2xl flex items-center justify-between transition-all hover:translate-x-1 group cursor-pointer",
                      block.severity === 'danger' ? 'border-s-4 border-s-danger' : 'border-s-4 border-s-warning'
                    )}
                  >
                     <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-surface-raised border border-hairline flex items-center justify-center transition-transform group-hover:scale-110">
                           <Zap className={cn("w-6 h-6", block.severity === 'danger' ? 'text-danger' : 'text-warning')} />
                        </div>
                        <div>
                           <h4 className="font-semibold text-sm text-foreground">{block.car}</h4>
                           <p className="text-[11px] text-text-muted">{tx(PAPER_WORD[block.type] ?? block.type)} · <span className="font-mono tabular whitespace-nowrap">{block.plate}</span></p>
                        </div>
                     </div>
                     <div className="shrink-0 ps-3 text-end">
                        <p className={cn("whitespace-nowrap text-[11px] font-medium", block.severity === 'danger' ? 'text-danger' : 'text-warning')}>
                          {/^\d+ DAYS LEFT$/.test(block.risk) ? `${parseInt(block.risk, 10)} ${tx('days left')}` : tx(block.risk === 'EXPIRED' ? 'expired' : block.risk)}
                        </p>
                        <span className="text-[11px] text-text-faint group-hover:text-primary transition-colors">{tx("Fix →")}</span>
                     </div>
                  </div>
                ))}
              </div>
            )}
          </div>
           {/* Operations overview */}
           <Card>
              <CardHeader className="p-0 mb-6">
                <CardTitle>{tx("Fleet right now")}</CardTitle>
              </CardHeader>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-surface border border-hairline rounded-xl text-center cursor-pointer hover:bg-surface-raised transition-colors" onClick={() => router.push('/dashboard/fleet')}>
                  <p className="text-lg font-semibold font-mono tabular text-success">{data.fleet.available}</p>
                  <p className="eyebrow">{tx("Available")}</p>
                </div>
                <div className="p-3 bg-surface border border-hairline rounded-xl text-center cursor-pointer hover:bg-surface-raised transition-colors" onClick={() => router.push('/dashboard/bookings')}>
                  <p className="text-lg font-semibold font-mono tabular text-foreground">{data.fleet.rented}</p>
                  <p className="eyebrow">{tx("Rented")}</p>
                </div>
                <div className="p-3 bg-surface border border-hairline rounded-xl text-center cursor-pointer hover:bg-surface-raised transition-colors" onClick={() => router.push('/dashboard/fleet')}>
                  <p className="text-lg font-semibold font-mono tabular text-warning">{data.fleet.maintenance}</p>
                  <p className="eyebrow">{tx("In repair")}</p>
                </div>
                <div className="p-3 bg-surface border border-hairline rounded-xl text-center cursor-pointer hover:bg-surface-raised transition-colors" onClick={() => router.push('/dashboard/fleet')}>
                  <p className="text-lg font-semibold font-mono tabular text-danger">{data.fleet.outOfService}</p>
                  <p className="eyebrow">{tx("Out of service")}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-hairline">
                <div
                  className="p-3 bg-surface border border-hairline rounded-xl flex items-center gap-3 cursor-pointer hover:bg-surface-raised transition-colors group"
                  onClick={() => router.push('/dashboard/bookings')}
                >
                  <div className="w-8 h-8 rounded-lg bg-surface-raised border border-hairline flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                    <Activity className="w-4 h-4 text-text-muted" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-lg font-semibold font-mono tabular text-foreground leading-none">{data.activeRentals}</p>
                    <p className="eyebrow mt-1">{tx("Active rentals")}</p>
                  </div>
                </div>
                <div
                  className="p-3 bg-surface border border-hairline rounded-xl flex items-center gap-3 cursor-pointer hover:bg-surface-raised transition-colors group"
                  onClick={() => router.push('/dashboard/customers')}
                >
                  <div className="w-8 h-8 rounded-lg bg-surface-raised border border-hairline flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                    <Users className="w-4 h-4 text-text-muted" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-lg font-semibold font-mono tabular text-foreground leading-none">{data.totalCustomers}</p>
                    <p className="eyebrow mt-1">{tx("Clients")}</p>
                  </div>
                </div>
              </div>
           </Card>
        </div>

        {/* ═══════ Right Sidebar ═══════ */}
        <div className="lg:col-span-4 space-y-8">
           {/* Star asset */}
           <Card padding="none" className="overflow-hidden">
              {data.starAsset ? (
                <>
                  <CarPhoto
                    src={data.starAsset.imageUrl}
                    alt={`${data.starAsset.brand} ${data.starAsset.model}`}
                    plate={data.starAsset.plate}
                    rounded="rounded-none"
                  />
                  <div className="p-6 space-y-5">
                     <div className="min-w-0">
                        <p className="eyebrow">{tx("Best earning car")}</p>
                        <h3 className="mt-1 truncate text-xl font-semibold tracking-tight text-foreground">
                          {data.starAsset.brand} {data.starAsset.model}
                        </h3>
                     </div>
                     <div className="space-y-2">
                        <div className="flex justify-between text-xs">
                           <span className="text-text-muted">{tx("Margin after repairs")}</span>
                           <span className={cn("flex items-center gap-1 font-mono tabular font-medium", data.starAsset.roi >= 0 ? "text-success" : "text-danger")}>
                             <TrendingUp className="w-3.5 h-3.5" />
                             {Math.round(data.starAsset.roi)}%
                           </span>
                        </div>
                        <div className="h-1.5 w-full bg-surface-raised rounded-full overflow-hidden">
                           <div
                             className={cn("h-full transition-all duration-1000", data.starAsset.roi >= 0 ? "bg-success" : "bg-danger")}
                             style={{ width: `${Math.min(Math.max(data.starAsset.roi, 0), 100)}%` }}
                           />
                        </div>
                        {data.starAsset.totalRevenue > 0 && (
                          <p className="text-xs text-text-muted">
                            {tx("Total earned")} · <span className="font-mono tabular">{data.starAsset.totalRevenue.toLocaleString()} MAD</span>
                          </p>
                        )}
                     </div>
                     <Button
                       className="w-full" variant="outline" size="sm"
                       onClick={() => router.push(`/dashboard/fleet/${data.starAsset!.id}`)}
                     >
                       <Eye className="w-3.5 h-3.5 me-2" />
                       {tx("View details")}
                     </Button>
                  </div>
                </>
              ) : (
                <div className="p-6 py-10 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-surface-raised border border-hairline flex items-center justify-center mx-auto mb-3">
                    <Car className="w-6 h-6 text-text-faint" />
                  </div>
                  <p className="text-sm font-medium text-foreground">{tx("No cars yet")}</p>
                  <Button variant="outline" size="sm" className="mt-4" onClick={() => router.push('/dashboard/fleet')}>
                    {tx("Add your first car")}
                  </Button>
                </div>
              )}
           </Card>

           {/* Live activity */}
           <Card>
              <CardHeader className="p-0 mb-8">
                 <CardTitle>{tx("Recent activity")}</CardTitle>
                 <Activity className="w-4 h-4 text-text-faint" />
              </CardHeader>
              <div className="space-y-6">
                 {data.liveActivity.length === 0 ? (
                   <div className="text-center py-8">
                     <Clock className="w-8 h-8 text-text-faint mx-auto mb-3" />
                     <p className="text-sm text-text-muted">{tx("No recent activity")}</p>
                   </div>
                 ) : (
                   data.liveActivity.slice(0, 5).map((activity, i) => {
                     const colorMap: Record<string, string> = {
                       'New Booking': 'bg-success',
                       'Car Added': 'bg-info',
                       'Car Updated': 'bg-info',
                       'Price Updated': 'bg-warning',
                       'Booking Status Changed': 'bg-info',
                       'Car Removed': 'bg-danger',
                     };
                     const dotColor = colorMap[activity.action] || 'bg-text-faint';

                     return (
                       <div key={activity.id || i} className="flex gap-4 items-center group cursor-pointer" onClick={() => {
                         // AuditLog stores entityType in UPPERCASE (BOOKING, CAR, ...);
                         // normalize defensively so routing never silently breaks.
                         const entity = (activity.entityType || '').toUpperCase();
                         if (entity === 'BOOKING') router.push('/dashboard/bookings');
                         else if (entity === 'CAR') router.push('/dashboard/fleet');
                         else if (entity === 'CUSTOMER') router.push('/dashboard/customers');
                         else showToast('info', tx(ACTIVITY_TEXT[activity.action] ?? activity.action), `${activity.user} · ${activity.time}`);
                       }}>
                          <div className="relative shrink-0">
                             <Avatar name={activity.user} size={36} />
                             <div className={cn("absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full border-2 border-background", dotColor)} />
                          </div>
                          <div className="flex-1 min-w-0">
                             <p className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">{activity.user}</p>
                             <p className="text-xs text-text-muted">{tx(ACTIVITY_TEXT[activity.action] ?? activity.action)}</p>
                          </div>
                          <span className="text-[11px] font-mono tabular text-text-faint shrink-0">{activity.time === 'Just now' ? tx('Just now') : activity.time}</span>
                       </div>
                     );
                   })
                 )}
              </div>
           </Card>

        </div>
      </div>

      {/* ═══════ Booking Modal ═══════ */}
      <Modal
        isOpen={isBookingModalOpen}
        onClose={closeBookingModal}
        title={tx("New booking")}
        description={tx("Book a car and create the contract")}
        size="lg"
      >
        <form onSubmit={handleNewBooking} className="space-y-8">
           <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2">
                 <div className="flex items-center justify-between px-1">
                    <p className="eyebrow">{tx("Client")} <span className="text-danger">*</span></p>
                    <button
                      type="button"
                      onClick={() => setIsRegisterOpen((v) => !v)}
                      className="text-xs font-medium text-primary hover:text-primary/70 transition-colors"
                    >
                      {isRegisterOpen ? '− Cancel' : '+ Walk-in'}
                    </button>
                 </div>
                 <Combobox
                   options={customerOptions.map((c) => ({ id: c.id, label: c.label, sublabel: c.phone }))}
                   value={selectedCustomerId}
                   onChange={setSelectedCustomerId}
                   placeholder={customerOptions.length === 0 ? 'No customers — register a walk-in' : 'Select Customer...'}
                   emptyText={tx("No matching client")}
                   icon={<QrCode className="w-4 h-4" />}
                 />
              </div>
              <div className="space-y-2">
                 <p className="eyebrow px-1">{tx("Car")}</p>
                 <Combobox
                   options={data.availableCars.map((car) => ({
                     id: car.id,
                     label: car.label,
                     sublabel: `${car.pricePerDay.toLocaleString()} MAD/day`,
                   }))}
                   value={selectedCarId}
                   onChange={handleCarSelect}
                   placeholder={tx("Choose a car...")}
                   emptyText={tx("No car available")}
                 />
              </div>
           </div>

           {/* ═══════ Pillar 6: Client Risk Assessment ═══════ */}
           {selectedCustomerId && (
             <RiskAssessmentPanel
               assessment={risk.data}
               isLoading={risk.isPending}
               isError={risk.isError}
               overrideReason={overrideReason}
               onOverrideChange={setOverrideReason}
             />
           )}

           {isRegisterOpen && (
             <div className="p-5 glass rounded-2xl space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                <p className="eyebrow">{tx("New client")}</p>
                <div className="grid grid-cols-2 gap-4">
                   <input
                     value={walkIn.firstName}
                     onChange={(e) => setWalkIn((w) => ({ ...w, firstName: e.target.value }))}
                     placeholder={tx("First name *")}
                     className="w-full bg-surface border border-hairline rounded-xl px-4 py-3.5 text-sm font-medium text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
                   />
                   <input
                     value={walkIn.lastName}
                     onChange={(e) => setWalkIn((w) => ({ ...w, lastName: e.target.value }))}
                     placeholder={tx("Last name *")}
                     className="w-full bg-surface border border-hairline rounded-xl px-4 py-3.5 text-sm font-medium text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
                   />
                   <input
                     value={walkIn.phone}
                     onChange={(e) => setWalkIn((w) => ({ ...w, phone: e.target.value }))}
                     placeholder={tx("Phone *")}
                     className="w-full bg-surface border border-hairline rounded-xl px-4 py-3.5 text-sm font-medium text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
                   />
                   <input
                     value={walkIn.identityNumber}
                     onChange={(e) => setWalkIn((w) => ({ ...w, identityNumber: e.target.value }))}
                     placeholder={tx("CIN / ID number *")}
                     className="w-full bg-surface border border-hairline rounded-xl px-4 py-3.5 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
                   />
                </div>
                <Button type="button" size="sm" className="w-full" onClick={handleQuickRegister} disabled={isRegistering}>
                   {isRegistering
                     ? <Loader2 className="w-3.5 h-3.5 me-2 animate-spin" />
                     : <Plus className="w-3.5 h-3.5 me-2" />}
                   {tx("Register & select")}
                </Button>
             </div>
           )}

           <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2">
                 <p className="eyebrow px-1">{tx("Start date")}</p>
                 <input name="startDate" type="date" required min={new Date().toISOString().slice(0, 10)} className="w-full bg-surface border border-hairline rounded-xl px-4 py-4 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-all" />
              </div>
              <div className="space-y-2">
                 <p className="eyebrow px-1">{tx("Return date")}</p>
                 <input name="endDate" type="date" required min={new Date().toISOString().slice(0, 10)} className="w-full bg-surface border border-hairline rounded-xl px-4 py-4 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-all" />
              </div>
           </div>

           <div className="p-6 glass rounded-2xl flex items-center justify-between">
              <div>
                 <p className="eyebrow mb-1">{tx("Daily rate")}</p>
                 <p className="text-3xl font-semibold tracking-tight text-foreground">
                   <span className="font-mono tabular">{bookingPrice > 0 ? `${bookingPrice.toLocaleString()}` : '—'}</span> <span className="text-sm font-normal text-text-faint">MAD/day</span>
                 </p>
              </div>
              <div className="text-end">
                 <p className="eyebrow">{tx("VAT included")}</p>
                 {risk.data && risk.data.depositMultiplier && risk.data.depositMultiplier > 1 ? (
                   <p className="text-[11px] font-medium text-warning mt-1 border border-warning/25 px-2 py-0.5 rounded-full inline-block">
                     {tx("Deposit")} <span className="font-mono tabular">×{risk.data.depositMultiplier}</span> · risk uplift
                   </p>
                 ) : bookingPrice > 0 && (
                   <p className="text-[11px] font-medium text-success mt-1 border border-success/20 px-2 py-0.5 rounded-full inline-block">{tx("Live rate")}</p>
                 )}
              </div>
           </div>

           <div className="flex gap-4">
              <Button type="button" variant="outline" className="flex-1 py-4" onClick={closeBookingModal}>{tx("Cancel")}</Button>
              {risk.data?.blocked ? (
                <Button
                  type="submit"
                  variant="danger"
                  className="flex-1 py-4"
                  isLoading={bookingMutation.isPending}
                >
                  {overrideReason.trim() ? 'Override & confirm' : 'Booking locked — override required'}
                </Button>
              ) : (
                <Button type="submit" className="flex-1 py-4" isLoading={bookingMutation.isPending}>
                  {tx("Confirm booking")}
                </Button>
              )}
           </div>
        </form>
      </Modal>

      {/* ═══════ Guardian Intervention Modal ═══════ */}
      <Modal
        isOpen={isGuardianModalOpen}
        onClose={() => setIsGuardianModalOpen(false)}
        title={tx("Paper to renew")}
        description={tx("Renew this paper before the next rental")}
      >
         {selectedBlock && (
           <div className="space-y-6">
              <div className={cn(
                "p-4 border rounded-2xl",
                selectedBlock.severity === 'danger' ? 'bg-danger/10 border-danger/20' : 'bg-warning/10 border-warning/20'
              )}>
                 <p className={cn(
                   "text-xs font-semibold mb-1",
                   selectedBlock.severity === 'danger' ? 'text-danger' : 'text-warning'
                 )}>
                   {selectedBlock.car} · {selectedBlock.plate}
                 </p>
                 <p className="text-xs text-text-muted leading-relaxed">
                   {tx(PAPER_WORD[selectedBlock.type] ?? selectedBlock.type)}: {selectedBlock.severity === 'danger' ? tx('This paper has ended. The car cannot be booked until you renew it.') : tx('This paper ends soon. Renew it, or the car can no longer be booked.')}
                 </p>
              </div>
              <div className="space-y-3">
                 <p className="eyebrow px-1">{tx("Quick actions")}</p>
                 <Button
                   className="w-full justify-between"
                   onClick={() => {
                     setIsGuardianModalOpen(false);
                     router.push(`/dashboard/fleet/${selectedBlock.carId}`);
                   }}
                 >
                   {tx("View car details")}
                   <ArrowRight className="w-4 h-4" />
                 </Button>
                 <Button
                   variant="outline"
                   className="w-full justify-between"
                   onClick={async () => {
                     const paper = tx(PAPER_WORD[selectedBlock.type] ?? selectedBlock.type);
                     try {
                       await api.post('/tasks', {
                         title: `${tx('Renew')}: ${paper} – ${selectedBlock.car}`,
                         description: selectedBlock.plate,
                         priority: selectedBlock.severity === 'danger' ? 'URGENT' : 'HIGH',
                       });
                       setIsGuardianModalOpen(false);
                       showToast('success', tx('Task added'), selectedBlock.car);
                     } catch {
                       showToast('danger', tx('The task was not saved'), tx('Please try again.'));
                     }
                   }}
                 >
                   <span className="flex items-center gap-2">
                     <Wrench className="w-3.5 h-3.5" />
                     {tx("Create renewal task")}
                   </span>
                   <ArrowRight className="w-4 h-4" />
                 </Button>
              </div>
           </div>
         )}
      </Modal>
    </div>
  );
}
