"use client";

import { useTranslations } from 'next-intl';
import React, { useCallback, useEffect, useMemo, useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Skeleton, SkeletonRows } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { Avatar } from '@/components/ui/Avatar';
import {
  CheckCircle2,
  ShieldCheck,
  Wrench,
  TrendingUp,
  History,
  AlertTriangle,
  Clock,
  FileText,
  ChevronLeft,
  Plus,
  Zap,
  Trash2,
  DollarSign,
  Fuel,
  Cog,
  Gauge,
  CalendarDays,
  RefreshCw,
  Download,
  Loader2,
  Pencil,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
import { getVaultDownloadUrl } from '@/lib/vault';
import { useCarDetail } from './useCarDetail';
import { VaultFileAttachment, type AttachedVaultFile } from './VaultFileAttachment';
import {
  CAR_STATUSES,
  CAR_STATUS_LABEL,
  STATUS_STYLES,
  HEALTH_STYLES,
  DOC_STATUS_HEALTH,
  DOC_TYPES,
  MAINTENANCE_TYPES,
  complianceScore,
  complianceHealth,
  daysUntil,
  formatDate,
  type CarDocument,
  type CarStatus,
} from '../types';
import { useTx } from '@/i18n/tx';
import { PAPER, word } from '@/lib/words';
import { Can } from '@/components/Can';
import { LockNotice } from '@/components/LockNotice';
import { useCarLock } from '@/lib/useCarLock';
import { EditCarModal } from '@/components/cars/EditCarModal';
import { useAuth } from '@/lib/contexts/AuthContext';
import { StatusChip } from '../../bookings/BookingRow';
import type { BookingStatus } from '../../bookings/types';
import { count } from '@/lib/numbers';
import { useDates } from '@/lib/useDates';
import { NewBookingModal } from '@/components/booking/NewBookingWindow';

const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-5 text-sm font-semibold text-foreground hover:bg-foreground/5';

type TabId = 'overview' | 'guardian' | 'maintenance' | 'analytics';

const TABS: Array<{ id: TabId; label: string; icon: React.ElementType }> = [
  { id: 'overview', label: 'Overview', icon: History },
  { id: 'guardian', label: 'Papers', icon: ShieldCheck },
  { id: 'maintenance', label: 'Repairs', icon: Wrench },
  { id: 'analytics', label: 'Money', icon: TrendingUp },
];


const inputCls =
  'w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm font-medium text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint';

const REPAIR_WORD: Record<string, string> = { VIDANGE: 'Oil and service', TIRES: 'Tires', BRAKES: 'Brakes', REPAIR: 'Repair', GENERAL: 'General check' };
const REPAIR_STATE: Record<string, string> = { COMPLETED: 'Finished', IN_GARAGE: 'In the garage', PENDING: 'Planned', SCHEDULED: 'Planned' };
const SPEC_WORD: Record<string, string> = { PETROL: 'Petrol', DIESEL: 'Diesel', HYBRID: 'Hybrid', ELECTRIC: 'Electric', AUTOMATIC: 'Automatic', MANUAL: 'Manual' };

export default function CarProfile({ params }: { params: Promise<{ id: string }> }) {
  const { can } = useAuth();
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const { id } = use(params);
  const router = useRouter();
  const { showToast } = useToast();
  const { data: car, isLoading, error, refetch } = useCarDetail(id);
  const { range: formatRange } = useDates();

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  // One person at a time: opening the page keeps the car for you.
  const lock = useCarLock('car', id, {
    canTake: can('fleet.manage'),
    onFree: useCallback(() => {
      refetch();
      showToast('success', tx('This car is free again'), tx('You can change it now.'));
    }, [refetch, showToast, tx]),
  });
  const locked = !!lock.by;
  // The button in the reminder email opens the papers directly.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'papers') setActiveTab('guardian');
  }, []);
  const [isMaintenanceModalOpen, setIsMaintenanceModalOpen] = useState(false);
  const [booking, setBooking] = useState(false);
  // The same object while the window is open, or it would start again.
  const carId = car?.id;
  const forThisCar = useMemo(() => (carId ? { carId } : undefined), [carId]);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const closeEdit = useCallback(() => setIsEditOpen(false), []);
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [renewingDoc, setRenewingDoc] = useState<CarDocument | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [attachedFile, setAttachedFile] = useState<AttachedVaultFile | null>(null);
  const [viewingDocId, setViewingDocId] = useState<string | null>(null);

  // ── Mutations ─────────────────────────────────────────────────────
  const handleUpdateStatus = async (newStatus: CarStatus) => {
    if (!car || newStatus === car.status) {
      setIsStatusModalOpen(false);
      return;
    }
    setIsMutating(true);
    try {
      await api.patch(`/cars/${car.id}`, { status: newStatus });
      setIsStatusModalOpen(false);
      showToast('info', tx('Status changed'), tx(CAR_STATUS_LABEL[newStatus as keyof typeof CAR_STATUS_LABEL] ?? newStatus));
      refetch();
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to update status';
      showToast('danger', 'Update Failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
    } finally {
      setIsMutating(false);
    }
  };

  const handleLogMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!car) return;
    const formData = new FormData(e.target as HTMLFormElement);
    const type = formData.get('type') as string;
    const description = (formData.get('description') as string)?.trim();
    const cost = parseFloat(formData.get('cost') as string);
    const mileageRaw = (formData.get('mileage') as string)?.trim();
    const garageName = (formData.get('garage') as string)?.trim();

    if (!description) {
      showToast('danger', 'Missing Description', 'Describe the mechanical intervention.');
      return;
    }
    if (!Number.isFinite(cost) || cost < 0) {
      showToast('danger', 'Invalid Cost', 'Enter a valid cost (0 or more).');
      return;
    }
    const mileage = mileageRaw ? parseInt(mileageRaw, 10) : undefined;
    if (mileageRaw && (!Number.isInteger(mileage) || (mileage as number) < 0)) {
      showToast('danger', 'Invalid Mileage', 'Mileage must be a positive number.');
      return;
    }

    setIsMutating(true);
    try {
      await api.post('/maintenance', {
        carId: car.id,
        type,
        description,
        cost,
        ...(mileage !== undefined ? { mileage } : {}),
        ...(garageName ? { garageName } : {}),
      });
      setIsMaintenanceModalOpen(false);
      showToast('success', tx('Repair added'), tx('The margin of this car is up to date.'));
      refetch();
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to log maintenance';
      showToast('danger', 'Sync Failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
    } finally {
      setIsMutating(false);
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!car) return;
    const formData = new FormData(e.target as HTMLFormElement);
    const type = formData.get('type') as string;
    const expiryDate = formData.get('expiryDate') as string;
    const issueDate = formData.get('issueDate') as string;

    if (!expiryDate) {
      showToast('danger', 'Missing Expiry', 'The expiry date is required for compliance tracking.');
      return;
    }

    setIsMutating(true);
    try {
      await api.post('/documents', {
        carId: car.id,
        type,
        expiryDate,
        ...(issueDate ? { issueDate } : {}),
        ...(attachedFile ? { vaultFileId: attachedFile.id } : {}),
      });
      setIsDocModalOpen(false);
      setAttachedFile(null);
      showToast('success', tx('Paper added'), tx('You get a reminder before it ends.'));
      refetch();
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to register document';
      showToast('danger', 'Registration Failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
    } finally {
      setIsMutating(false);
    }
  };

  const handleRenewDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewingDoc) return;
    const formData = new FormData(e.target as HTMLFormElement);
    const expiryDate = formData.get('expiryDate') as string;
    if (!expiryDate) {
      showToast('danger', 'Missing Expiry', 'Select the new expiry date.');
      return;
    }

    setIsMutating(true);
    try {
      await api.patch(`/documents/${renewingDoc.id}`, {
        expiryDate,
        ...(attachedFile ? { vaultFileId: attachedFile.id } : {}),
      });
      setRenewingDoc(null);
      setAttachedFile(null);
      showToast('success', 'Document Renewed', tx(word(PAPER, renewingDoc.type)));
      refetch();
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to renew document';
      showToast('danger', 'Renewal Failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
    } finally {
      setIsMutating(false);
    }
  };

  const closeDocModal = () => {
    setIsDocModalOpen(false);
    setAttachedFile(null);
  };

  const closeRenewModal = () => {
    setRenewingDoc(null);
    setAttachedFile(null);
  };

  const handleViewDocument = async (doc: CarDocument) => {
    if (!doc.vaultFileId) return;
    setViewingDocId(doc.id);
    try {
      const url = await getVaultDownloadUrl(doc.vaultFileId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      const msg =
        err?.response?.status === 503
          ? 'Vault storage isn’t configured yet.'
          : err?.response?.data?.message || 'Could not generate a download link.';
      showToast('danger', 'View Failed', msg);
    } finally {
      setViewingDocId(null);
    }
  };

  const handleDelete = async () => {
    if (!car) return;
    setIsMutating(true);
    try {
      await api.delete(`/cars/${car.id}`);
      showToast('success', tx('Car removed'), `${car.brand} ${car.model}`);
      router.push('/dashboard/fleet');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to delete vehicle';
      showToast('danger', 'Deletion Blocked', Array.isArray(msg) ? msg.join(' ') : String(msg));
      setIsDeleteModalOpen(false);
      setIsMutating(false);
    }
  };

  // ── Loading state ─────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="space-y-8 animate-in fade-in duration-500 pb-20">
        <div className="flex items-center justify-between">
          <Skeleton className="w-32 h-4" />
          <div className="flex gap-3">
            <Skeleton className="w-28 h-9 rounded-xl" />
            <Skeleton className="w-36 h-9 rounded-xl" />
          </div>
        </div>
        <div className="rounded-2xl bg-surface border border-hairline p-6 flex items-center gap-8">
          <Skeleton className="w-24 h-24 rounded-3xl shrink-0" />
          <div className="flex-1 space-y-3">
            <Skeleton className="w-1/2 h-7" />
            <Skeleton className="w-1/3 h-3.5" />
          </div>
          <Skeleton className="w-40 h-14 rounded-2xl" />
        </div>
        <div className="flex gap-8 border-b border-hairline pb-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="w-24 h-4" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 rounded-2xl bg-surface border border-hairline p-6">
            <SkeletonRows rows={5} />
          </div>
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  // ── Error state ───────────────────────────────────────────────────
  if (error || !car) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 animate-in fade-in duration-500">
        <div className="w-20 h-20 rounded-3xl bg-danger/10 flex items-center justify-center border border-danger/20">
          <AlertTriangle className="w-8 h-8 text-danger" />
        </div>
        <div className="text-center">
          <p className="text-base font-semibold tracking-tight text-foreground">{tx("This car could not be loaded")}</p>
          <p className="mt-2 max-w-sm text-sm text-text-muted">{error || 'Vehicle not found'}</p>
        </div>
        <div className="flex gap-3">
          <Link href="/dashboard/fleet">
            <Button variant="outline">
              <ChevronLeft className="w-4 h-4 me-2" /> {tx("Back to fleet")}
            </Button>
          </Link>
          <Button onClick={refetch}>
            <RefreshCw className="w-4 h-4 me-2" /> {tx("Try again")}
          </Button>
        </div>
      </div>
    );
  }

  const statusStyle = STATUS_STYLES[car.status];
  const score = complianceScore(car.documents);
  const health = complianceHealth(score);
  const kmToService =
    car.nextServiceKm !== null ? car.nextServiceKm - car.mileage : null;

  /** The workshop did the oil change: the next one is 10 000 km later. */
  const serviceDone = async () => {
    const next = car.mileage + 10_000;
    try {
      await api.patch(`/cars/${car.id}`, { nextServiceKm: next });
      showToast('success', tx('Service done'), `${tx('Next service at (km)')}: ${count(next)}`);
      refetch();
    } catch {
      showToast('danger', tx('Not changed'), tx('Please try again.'));
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      {/* ═══════ Breadcrumb & Actions ═══════ */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <Link href="/dashboard/fleet" className="group flex min-h-11 w-fit items-center gap-2 text-text-muted transition-colors hover:text-foreground">
          <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1 rtl:rotate-180" />
          <span className="text-sm">{tx("All cars")}</span>
        </Link>
        <div className="page-actions max-sm:w-full">
          <Can right="fleet.manage"><Button disabled={locked} variant="outline" onClick={() => setIsEditOpen(true)}><Pencil className="h-4 w-4" />{tx('Change')}</Button></Can>
          <Can right="fleet.manage"><Button disabled={locked} variant="outline" onClick={() => setIsStatusModalOpen(true)}><Zap className="h-4 w-4" />{tx("Change status")}</Button></Can>
          <Can right="work_order.manage"><Link href={`/dashboard/work-orders?car=${car.id}`} className={action}><Wrench className="h-4 w-4" />{tx('New repair')}</Link></Can>
          {car.status !== 'OUT_OF_SERVICE' && <Can right="booking.create"><Button onClick={() => setBooking(true)}><Plus className="h-4 w-4" />{tx('New booking')}</Button></Can>}
        </div>
      </div>

      {lock.by && <LockNotice by={lock.by} kind="car" />}

      {/* ═══════ Hero Card ═══════ */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-col md:flex-row">
          <div className="md:w-80 lg:w-96 shrink-0">
            <CarPhoto
              size="card"
              src={car.imageUrl}
              alt={`${car.brand} ${car.model}`}
              plate={car.licensePlate}
              price={`${count(car.pricePerDay)} ${tx('MAD/day')}`}
              rounded="rounded-none"
              className="h-full"
            />
          </div>
          <div className="flex flex-1 flex-col justify-between gap-6 p-6 md:p-8">
            <div>
              <div className="mb-1.5 flex flex-wrap items-center gap-3">
                <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">
                  {car.brand} {car.model}
                </h1>
                <span className={cn(
                  'flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium',
                  statusStyle.text, statusStyle.bg, statusStyle.border,
                )}>
                  <span className={cn('w-1.5 h-1.5 rounded-full', statusStyle.dot)} />
                  {tx(CAR_STATUS_LABEL[car.status] ?? car.status)}
                </span>
                {score === 100 && <span className="flex items-center gap-1.5 text-sm font-medium text-success"><ShieldCheck className="h-4 w-4" />{tx("Papers are valid")}</span>}
              </div>
              <p className="text-sm text-text-muted">
                <span className="font-mono tabular">{car.licensePlate}</span>
                <span className="mx-1.5 text-text-faint">·</span>
                <span className="font-mono tabular">{car.year}</span>
                <span className="mx-1.5 text-text-faint">·</span>
                <span className="font-mono tabular">{count(car.mileage)}</span> km
              </p>
            </div>
            {car.financials && <div className="flex gap-10">
              <div>
                <p className="eyebrow">{tx("Margin after repairs")}</p>
                <p className={cn('mt-1 text-2xl font-semibold tracking-tight font-mono tabular', car.currentRoi >= 0 ? 'text-success' : 'text-danger')}>
                  {Math.round(car.currentRoi)}%
                </p>
              </div>
              <div>
                <p className="eyebrow">{tx("Money received")}</p>
                <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
                  <span className="font-mono tabular metal-text">{count(car.financials.totalRevenue)}</span>
                  <span className="ms-1.5 text-sm font-normal text-text-faint">{tx('MAD')}</span>
                </p>
              </div>
            </div>}
          </div>
        </div>
      </Card>

      {/* ═══════ Tabs ═══════ */}
      <div className="flex gap-8 border-b border-hairline overflow-x-auto">
        {TABS.filter((tab) => tab.id !== 'analytics' || can('finance.view')).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              'relative flex min-h-11 items-center gap-2 whitespace-nowrap pb-3 pt-1 text-sm font-medium transition-colors',
              activeTab === tab.id ? 'text-primary' : 'text-text-muted hover:text-foreground',
            )}
          >
            <tab.icon className="w-4 h-4" />
            {tx(tab.label)}
            {tab.id === 'guardian' && car.documents.some((d) => d.status !== 'VALID') && (
              <span className="w-1.5 h-1.5 rounded-full bg-danger" />
            )}
            {activeTab === tab.id && (
              <div className="absolute bottom-0 start-0 end-0 h-0.5 rounded-t-full bg-primary" />
            )}
          </button>
        ))}
      </div>

      {/* ═══════ Tab Content ═══════ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* ── OVERVIEW ── */}
        {activeTab === 'overview' && (
          <>
            <div className="lg:col-span-2 space-y-6">
              <CardHeader className="px-0">
                <CardTitle>{tx("Rental history")}</CardTitle>
                <CardDescription>{car.bookings.length} {tx('last rentals')}</CardDescription>
              </CardHeader>
              {car.bookings.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title={tx("No rentals yet")}
                  description={tx("Rentals of this car will show here.")}
                />
              ) : (
                <div className="space-y-4">
                  {car.bookings.map((booking) => {
                    const renterName = booking.customer
                      ? `${booking.customer.firstName} ${booking.customer.lastName}`
                      : 'Unassigned customer';
                    return (
                    <Link key={booking.id} href={`/dashboard/bookings?booking=${booking.id}`} className="group flex items-center justify-between gap-4 rounded-xl border border-hairline bg-surface p-4 transition-colors hover:bg-surface-raised">
                      <div className="flex items-center gap-4 min-w-0">
                        <Avatar name={booking.customer ? renterName : undefined} size={40} />
                        <div className="min-w-0">
                          <p dir="auto" className="truncate text-sm font-medium text-foreground">
                            {renterName}
                          </p>
                          <p className="mt-0.5 text-xs text-text-muted">
                            {formatRange(booking.startDate, booking.endDate)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <p className="hidden text-xs text-foreground sm:block">
                          <span className="font-mono tabular font-medium">{count(booking.totalPrice)}</span> <span className="text-xs text-text-faint">{tx('MAD')}</span>
                        </p>
                        <StatusChip status={booking.status as BookingStatus} />
                      </div>
                    </Link>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="space-y-6">
              <Card>
                <CardTitle className="mb-4">{tx("Car papers")}</CardTitle>
                <div className="relative w-32 h-32 mx-auto">
                  {/* Decorative gauge — the score is announced via the visible text below. */}
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                    <circle cx="18" cy="18" r="16" fill="none" className="stroke-hairline" strokeWidth="3" />
                    <circle
                      cx="18" cy="18" r="16" fill="none"
                      className={cn('transition-all duration-1000', {
                        'stroke-success': health === 'success',
                        'stroke-warning': health === 'warning',
                        'stroke-danger': health === 'danger',
                      })}
                      strokeWidth="3"
                      strokeDasharray={`${score}, 100`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-3xl font-semibold tracking-tight text-foreground font-mono tabular">{score}</span>
                    <span className="eyebrow">{tx("valid")}</span>
                  </div>
                </div>
                <p className="mt-6 text-center text-xs text-text-muted">
                  {car.documents.length === 0
                    ? tx("No documents registered yet.")
                    : `${car.documents.filter((d) => d.status === 'VALID').length}/${car.documents.length} ${tx('papers valid')}`}
                </p>
              </Card>
              <Card>
                <CardTitle className="mb-5">{tx("About this car")}</CardTitle>
                <div className="space-y-4">
                  {[
                    { icon: Fuel, label: 'Fuel', value: tx(SPEC_WORD[car.fuelType] ?? car.fuelType) },
                    { icon: Cog, label: 'Gearbox', value: tx(SPEC_WORD[car.gearbox] ?? car.gearbox) },
                    { icon: Gauge, label: 'Mileage', value: `${count(car.mileage)} km` },
                    { icon: DollarSign, label: 'Price per day', value: `${count(car.pricePerDay)} ${tx('MAD')}` },
                  ].map((spec) => (
                    <div key={spec.label} className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <spec.icon className="w-4 h-4 text-text-faint" />
                        <span className="eyebrow">{tx(spec.label)}</span>
                      </div>
                      <span className="text-sm font-medium text-foreground font-mono tabular">{spec.value}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </>
        )}

        {/* ── GUARDIAN ── */}
        {activeTab === 'guardian' && (
          <div className="lg:col-span-3 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>{tx("Car papers")}</CardTitle>
                <CardDescription className="mt-1">{tx("With the date each paper ends")}</CardDescription>
              </div>
              <Can right="fleet.manage"><Button disabled={locked} size="sm" onClick={() => setIsDocModalOpen(true)}>
                <Plus className="w-4 h-4 me-2" />
                {tx("Add paper")}
              </Button></Can>
            </div>
            {car.documents.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title={tx("No papers yet")}
                description={tx("Add insurance, registration, inspection and tax sticker. A car with expired papers cannot be booked.")}
                action={
                  <Can right="fleet.manage"><Button disabled={locked} size="sm" onClick={() => setIsDocModalOpen(true)}>
                    <Plus className="w-4 h-4 me-2" /> {tx("Add the first paper")}
                  </Button></Can>
                }
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {car.documents.map((doc) => {
                  const docHealth = DOC_STATUS_HEALTH[doc.status] ?? 'success';
                  const days = daysUntil(doc.expiryDate);
                  const timerLabel =
                    days < 0
                      ? tx('Out of date')
                      : days === 0
                        ? tx('Last day today')
                        : `${days} ${tx(days === 1 ? 'day left' : 'days left')}`;
                  return (
                    <Card
                      key={doc.id}
                      className={cn('border-l-4 group transition-all', HEALTH_STYLES[docHealth].borderL)}
                    >
                      <div className="flex justify-between items-start mb-6">
                        <div className={cn(
                          'w-10 h-10 rounded-xl flex items-center justify-center border',
                          docHealth === 'danger' && 'bg-danger/10 text-danger border-danger/20',
                          docHealth === 'warning' && 'bg-warning/10 text-warning border-warning/20',
                          docHealth === 'success' && 'bg-success/10 text-success border-success/20',
                        )}>
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="flex items-center gap-1">
                          {doc.vaultFileId && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="w-8 h-8 p-0"
                              disabled={viewingDocId === doc.id}
                              onClick={() => handleViewDocument(doc)}
                              aria-label={`${tx('Open')} ${tx(word(PAPER, doc.type))}`}
                            >
                              {viewingDocId === doc.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-text-muted" />
                              ) : (
                                <Download className="w-3.5 h-3.5 text-text-muted" />
                              )}
                            </Button>
                          )}
                          <Can right="fleet.manage"><Button disabled={locked} variant="ghost" size="sm" onClick={() => setRenewingDoc(doc)}>
                            <RefreshCw className="w-3.5 h-3.5 me-1.5" />
                            {tx("Renew")}
                          </Button></Can>
                        </div>
                      </div>
                      <h3 className="font-semibold tracking-tight text-foreground">{tx(word(PAPER, doc.type))}</h3>
                      <p className="mt-1 text-xs text-text-faint">
                        {tx("Ends on")} <span className="font-mono tabular">{formatDate(doc.expiryDate)}</span>
                      </p>
                      <div className="mt-4 flex items-end justify-between">
                        <div>
                          <p className="eyebrow">{tx("Time left")}</p>
                          <p className={cn(
                            'mt-0.5 text-lg font-semibold font-mono tabular',
                            HEALTH_STYLES[docHealth].text,
                          )}>
                            {timerLabel}
                          </p>
                        </div>
                        {docHealth === 'danger' && <AlertTriangle className="w-5 h-5 text-danger mb-1" />}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── MECHANICAL ── */}
        {activeTab === 'maintenance' && (
          <div className="lg:col-span-3 space-y-6">
            {car.maintenance.length === 0 ? (
              <EmptyState
                icon={Wrench}
                title={tx("No repairs yet")}
                description={tx("Repairs will show here. Adding them keeps the margin correct.")}
                action={
                  <Can right="fleet.manage"><Button disabled={locked} size="sm" onClick={() => setIsMaintenanceModalOpen(true)}>
                    <Plus className="w-4 h-4 me-2" /> {tx("Add the first repair")}
                  </Button></Can>
                }
              />
            ) : (
              <Card padding="none" className="overflow-hidden">
                <div className="relative w-full overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="bg-surface-raised border-b border-hairline">
                      <tr>
                        <th className="px-6 py-3 eyebrow">{tx("Date")}</th>
                        <th className="px-6 py-3 eyebrow">{tx("Repair")}</th>
                        <th className="px-6 py-3 eyebrow">{tx("Garage")}</th>
                        <th className="px-6 py-3 eyebrow">{tx("Cost")}</th>
                        <th className="px-6 py-3 eyebrow text-end">{tx("Status")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {car.maintenance.map((record) => (
                        <tr key={record.id} className="group transition-colors hover:bg-surface-raised">
                          <td className="px-6 py-4 whitespace-nowrap text-xs text-text-muted font-mono tabular">
                            {formatDate(record.createdAt)}
                          </td>
                          <td className="px-6 py-4">
                            <p className="text-sm font-medium text-foreground">
                              {tx(REPAIR_WORD[record.type] ?? record.type.replace(/_/g, ' ').toLowerCase())}
                            </p>
                            <p className="text-xs text-text-faint">
                              {record.description}
                              {record.mileage ? <> · <span className="font-mono tabular">{count(record.mileage)}</span> km</> : ''}
                            </p>
                          </td>
                          <td className="px-6 py-4 text-xs text-text-muted">
                            {record.garageName || '—'}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-foreground font-mono tabular">
                            {record.cost === undefined ? '' : `${count(record.cost)} ${tx('MAD')}`}
                          </td>
                          <td className="px-6 py-4 text-end">
                            <span className={cn(
                              'rounded-md border px-2 py-0.5 text-xs font-medium',
                              record.status === 'COMPLETED'
                                ? 'text-success bg-success/10 border-success/20'
                                : record.status === 'IN_GARAGE'
                                  ? 'text-warning bg-warning/10 border-warning/20'
                                  : 'text-text-faint bg-surface-raised border-hairline',
                            )}>
                              {tx(REPAIR_STATE[record.status] ?? record.status.replace(/_/g, ' ').toLowerCase())}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-hairline bg-surface-raised">
                  <Clock className="w-6 h-6 text-text-muted" />
                </div>
                <div>
                  <CardTitle>{tx("Next service")}</CardTitle>
                  <p className="mt-1 text-xs leading-relaxed text-text-muted">
                    {car.nextServiceKm !== null ? (
                      <>{tx("Planned at")} <span className="font-medium text-foreground font-mono tabular">{count(car.nextServiceKm)} km</span>.</>
                    ) : (
                      tx('Not planned yet. Press “Change this car” to write it.')
                    )}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-end">
                {kmToService !== null ? (
                  <>
                    <p className={cn('text-xl font-semibold tracking-tight', kmToService <= 0 ? 'text-danger' : 'text-foreground')}>
                      {kmToService <= 0 ? tx("Overdue") : <><span className="font-mono tabular">{count(kmToService)}</span> km</>}
                    </p>
                    <p className="eyebrow">
                      {kmToService <= 0 ? tx("Service immediately") : tx("Until service")}
                    </p>
                  </>
                ) : (
                  <p className="text-xl font-semibold text-text-faint">—</p>
                )}
                {kmToService !== null && kmToService <= 1000 && (
                  <Can right="fleet.manage">
                    <Button size="sm" variant="outline" className="mt-2" onClick={serviceDone}>
                      <CheckCircle2 className="h-4 w-4" /> {tx('Service done')}
                    </Button>
                  </Can>
                )}
              </div>
            </Card>
          </div>
        )}

        {/* ── FINANCIAL ── */}
        {activeTab === 'analytics' && car.financials && (
          <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-8">
            <Card className="flex flex-col justify-between">
              <CardHeader className="p-0">
                <div>
                  <CardTitle>{tx("Money in and out")}</CardTitle>
                  <CardDescription>{tx("Only payments that were received")}</CardDescription>
                </div>
              </CardHeader>
              <div className="grid grid-cols-1 gap-4 mt-8">
                <div className="flex items-center justify-between rounded-2xl border border-hairline bg-surface-raised p-5">
                  <div>
                    <p className="eyebrow">{tx("Money received")}</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground"><span className="font-mono tabular">{count(car.financials.totalRevenue)}</span> <span className="text-sm font-normal text-text-faint">{tx('MAD')}</span></p>
                  </div>
                  <TrendingUp className="w-6 h-6 text-text-faint" />
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-hairline bg-surface-raised p-5">
                  <div>
                    <p className="eyebrow">{tx("Repair costs")}</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground"><span className="font-mono tabular">{count(car.financials.totalMaintenanceCost)}</span> <span className="text-sm font-normal text-text-faint">{tx('MAD')}</span></p>
                  </div>
                  <Wrench className="w-6 h-6 text-text-faint" />
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-hairline bg-surface-raised p-5">
                  <div>
                    <p className="eyebrow">{tx("Left after repairs")}</p>
                    <p className={cn('mt-1 text-2xl font-semibold tracking-tight', car.financials.netProfit >= 0 ? 'text-success' : 'text-danger')}>
                      <span className="font-mono tabular">{car.financials.netProfit >= 0 ? '+' : ''}{count(car.financials.netProfit)}</span> <span className="text-sm font-normal text-text-faint">{tx('MAD')}</span>
                    </p>
                  </div>
                  <DollarSign className="w-6 h-6 text-text-faint" />
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader className="p-0 mb-8">
                <div>
                  <CardTitle>{tx("How this car performs")}</CardTitle>
                  <CardDescription>{tx("What is left after repairs")}</CardDescription>
                </div>
              </CardHeader>
              <div className="space-y-8">
                <div className="p-5 rounded-2xl border border-hairline bg-surface-raised">
                  <p className={cn(
                    'text-xs font-semibold  mb-2',
                    car.currentRoi >= 50 ? 'text-success' : car.currentRoi >= 0 ? 'text-text-muted' : 'text-danger',
                  )}>
                    {car.currentRoi >= 50 ? tx('Very good') : car.currentRoi >= 0 ? tx('Good') : tx('Low')}
                  </p>
                  <p className="text-xs text-text-muted leading-relaxed">
                    {car.currentRoi >= 50
                      ? tx('Most of what this car earns stays with you.')
                      : car.currentRoi >= 0
                        ? tx('This car earns more than it costs. More rental days will help.')
                        : tx('Repairs cost more than this car earns. Check the price and the repairs.')}
                  </p>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="eyebrow">{tx("Margin")}</span>
                    <span className={cn('text-xs font-medium font-mono tabular', car.currentRoi >= 0 ? 'text-success' : 'text-danger')}>
                      {Math.round(car.currentRoi)}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full overflow-hidden border border-hairline bg-surface-raised">
                    <div
                      className={cn('h-full transition-all duration-1000', car.currentRoi >= 0 ? 'bg-success' : 'bg-danger')}
                      style={{ width: `${Math.min(Math.max(car.currentRoi, 0), 100)}%` }}
                    />
                  </div>
                  <p className="text-xs text-text-faint">
                    {car.bookings.length} {tx('last rentals')} · {car.maintenance.length} {tx('repairs')}
                  </p>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* Far from the everyday buttons, so nobody presses it by mistake. */}
      <Can right="fleet.manage">
        <div className="border-t border-hairline pt-6">
          <Button disabled={locked} variant="ghost" className="text-danger hover:bg-danger/10 hover:text-danger" onClick={() => setIsDeleteModalOpen(true)}><Trash2 className="h-4 w-4" />{tx("Remove car")}</Button>
        </div>
      </Can>

      <NewBookingModal isOpen={booking} initial={forThisCar} onClose={() => setBooking(false)} onCreated={(id) => router.push(`/dashboard/bookings?booking=${id}`)} />

      {/* ═══════ Maintenance Modal ═══════ */}
      <Modal
        isOpen={isMaintenanceModalOpen}
        onClose={() => setIsMaintenanceModalOpen(false)}
        title={tx("Add a repair")}
        description={tx("The cost is added to this car")}
      >
        <form onSubmit={handleLogMaintenance} className="space-y-6">
          <div className="space-y-1.5">
            <label htmlFor="id-page-f1" className="eyebrow block px-1">{tx("Type of repair")}</label>
            <select id="id-page-f1" name="type" className={cn(inputCls, 'appearance-none')}>
              {MAINTENANCE_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{tx(t.label)}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="id-page-f2" className="eyebrow block px-1">{tx("Description *")}</label>
            <input id="id-page-f2" name="description" required placeholder={tx("e.g. Full synthetic oil change + filter")} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="id-page-f3" className="eyebrow block px-1">{tx("Cost (MAD) *")}</label>
              <div className="relative">
                <DollarSign className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-faint pointer-events-none" />
                <input id="id-page-f3" name="cost" type="number" min={0} step="0.01" required placeholder="0.00" className={cn(inputCls, 'ps-11')} />
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="id-page-f4" className="eyebrow block px-1">{tx("Mileage (km)")}</label>
              <input id="id-page-f4" name="mileage" type="number" min={0} placeholder={count(car.mileage)} className={inputCls} />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="id-page-f5" className="eyebrow block px-1">{tx("Garage")}</label>
            <input id="id-page-f5" name="garage" placeholder={tx("Garage name")} className={inputCls} />
          </div>
          <div className="flex gap-4">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setIsMaintenanceModalOpen(false)} disabled={isMutating}>
              {tx("Cancel")}
            </Button>
            <Button type="submit" className="flex-1" isLoading={isMutating}>
              {isMutating ? tx("Syncing...") : tx("Sync mechanical data")}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ═══════ Status Modal ═══════ */}
      <EditCarModal car={car} isOpen={isEditOpen} onClose={closeEdit} onSaved={refetch} />
      <Modal
        isOpen={isStatusModalOpen}
        onClose={() => setIsStatusModalOpen(false)}
        title={tx("Change the status")}
        description={tx("Choose if this car can be rented")}
      >
        <div className="grid grid-cols-2 gap-4">
          {CAR_STATUSES.map((status) => {
            const style = STATUS_STYLES[status];
            const isActive = car.status === status;
            return (
              <button
                key={status}
                disabled={isMutating}
                onClick={() => handleUpdateStatus(status)}
                className={cn(
                  'p-5 rounded-2xl border transition-all hover:scale-[1.03] active:scale-[0.98] text-center disabled:opacity-50',
                  isActive
                    ? cn(style.bg, style.border, 'ring-1', style.ring)
                    : 'bg-surface border-hairline hover:border-border',
                )}
              >
                <p className={cn('text-xs font-semibold ', isActive ? style.text : 'text-text-faint')}>
                  {tx(CAR_STATUS_LABEL[status as keyof typeof CAR_STATUS_LABEL] ?? status)}
                </p>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* ═══════ Add Document Modal ═══════ */}
      <Modal
        isOpen={isDocModalOpen}
        onClose={closeDocModal}
        title={tx("Add paper")}
        description={tx("Add a paper and its end date")}
      >
        <form onSubmit={handleAddDocument} className="space-y-6">
          <div className="space-y-1.5">
            <label htmlFor="id-page-f6" className="eyebrow block px-1">{tx("Type of paper")}</label>
            <select id="id-page-f6" name="type" className={cn(inputCls, 'appearance-none')}>
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>{tx(word(PAPER, t))}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="id-page-f7" className="eyebrow block px-1">{tx("Start date")}</label>
              <input id="id-page-f7" name="issueDate" type="date" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="id-page-f8" className="eyebrow block px-1">{tx("End date *")}</label>
              <input id="id-page-f8" name="expiryDate" type="date" required className={inputCls} />
            </div>
          </div>
          <VaultFileAttachment
            value={attachedFile}
            onChange={setAttachedFile}
            disabled={isMutating}
            helperText="Attach a scan (optional)"
          />
          <div className="flex gap-4">
            <Button type="button" variant="outline" className="flex-1" onClick={closeDocModal} disabled={isMutating}>
              {tx("Cancel")}
            </Button>
            <Button type="submit" className="flex-1" isLoading={isMutating}>
              {isMutating ? tx("Registering...") : tx("Activate tracking")}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ═══════ Renew Document Modal ═══════ */}
      <Modal
        isOpen={renewingDoc !== null}
        onClose={closeRenewModal}
        title={tx("Renew the paper")}
        description={renewingDoc ? tx(word(PAPER, renewingDoc.type)) : ''}
      >
        {renewingDoc && (
          <form onSubmit={handleRenewDocument} className="space-y-6">
            <div className="p-4 rounded-2xl border border-hairline bg-surface-raised">
              <p className="eyebrow">{tx("Ends now on")}</p>
              <p className="mt-1 text-sm font-medium text-foreground font-mono tabular">{formatDate(renewingDoc.expiryDate)}</p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="id-page-f9" className="eyebrow block px-1">{tx("New end date *")}</label>
              <input id="id-page-f9" name="expiryDate" type="date" required className={inputCls} />
            </div>
            <VaultFileAttachment
              value={attachedFile}
              onChange={setAttachedFile}
              disabled={isMutating}
              helperText="Attach a new scan (optional — keeps the existing file if skipped)"
            />
            <div className="flex gap-4">
              <Button type="button" variant="outline" className="flex-1" onClick={closeRenewModal} disabled={isMutating}>
                {tx("Cancel")}
              </Button>
              <Button type="submit" className="flex-1" isLoading={isMutating}>
                {isMutating ? tx("Renewing...") : tx("Confirm renewal")}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ═══════ Delete Confirmation Modal ═══════ */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title={tx("Remove this car")}
        description={tx("This cannot be undone")}
        size="sm"
      >
        <div className="space-y-6">
          <div className="p-4 bg-danger/10 border border-danger/20 rounded-2xl">
            <p className="text-xs text-text-muted leading-relaxed">
              {tx("You are about to permanently remove")} <strong className="font-medium text-foreground">{car.brand} {car.model} (<span className="font-mono tabular">{car.licensePlate}</span>)</strong> {tx("from your fleet. Vehicles with booking history cannot be deleted — set them to")} <strong className="font-medium text-foreground">{tx("out of service")}</strong> {tx("instead to preserve financial records.")}
            </p>
          </div>
          <div className="flex gap-4">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setIsDeleteModalOpen(false)} disabled={isMutating}>
              {tx("Keep the car")}
            </Button>
            <Button type="button" variant="danger" className="flex-1" onClick={handleDelete} isLoading={isMutating}>
              <Trash2 className="w-4 h-4 me-2" />
              {isMutating ? tx("Removing...") : tx("Delete forever")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
