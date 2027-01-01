"use client";

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  Phone,
  Mail,
  Fingerprint,
  Globe,
  IdCard,
  MapPin,
  ShieldCheck,
  ShieldOff,
  AlertTriangle,
  MessageCircle,
  Pencil,
  Plus,
  Trash2,
  RefreshCw,
  CalendarDays,
  Wallet,
  History,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Skeleton, SkeletonRows } from '@/components/ui/Skeleton';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/badge';
import { AgencyImage, CarPhoto } from '@/components/ui/AgencyImage';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
import { useCustomerDetail } from './useCustomerDetail';
import { VaultAccessPanel } from './VaultAccessPanel';
import {
  CUSTOMER_STATUS_STYLES,
  fullName,
  type CustomerDetail,
} from '../types';
import { StatusChip } from '../../bookings/BookingRow';
import type { BookingStatus } from '../../bookings/types';
import { BLOCK_REASON, PAPER, word } from '@/lib/words';
import { hasIdNumber } from '@/lib/id-number';
import { useTx } from '@/i18n/tx';
import { useDates } from '@/lib/useDates';
import { Can } from '@/components/Can';
import { NewBookingModal } from '@/components/booking/NewBookingWindow';
import { fill, telLink, whatsappLink } from '@/lib/site';
import { countryName } from '@/lib/countries';
import { count } from '@/lib/numbers';
import { ClientForm } from '../ClientForm';
import { ClientCareCard, ContactHistory, useClientCare } from '@/components/care/ClientCareCard';
import { ClientPapers } from '../ClientPapers';
import { OldRentalForm } from '../OldRentalForm';
import { OldRentalRow } from '../OldRentalRow';

const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-5 text-sm font-semibold text-foreground hover:bg-foreground/5';

const inputCls =
  'w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint';

/** Accidents and damage on earlier rentals. The desk reads this before giving the next car. */
function PastProblems({ bookings, before }: { bookings: CustomerDetail['bookings']; before: number }) {
  const tx = useTx();
  const dates = useDates();
  const problems = bookings.flatMap((b) => (b.accidents ?? []).map((a) => ({ ...a, car: b.car })));
  if (problems.length === 0) {
    return (
      <p className="flex items-center gap-2.5 rounded-2xl bg-success/10 p-4 text-sm text-foreground">
        <ShieldCheck className="h-5 w-5 shrink-0 text-success" />
        {bookings.length ? tx('No accident on past rentals.') : before ? fill(tx(before === 1 ? 'Old client: 1 rental before CarHub.' : 'Old client: {n} rentals before CarHub.'), { n: before }) : tx('First rental: nothing to report yet.')}
      </p>
    );
  }
  return (
    <section className="rounded-2xl border border-amber-500/50 bg-amber-400/15 p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
        <AlertTriangle className="h-5 w-5 text-warning" />
        {tx('Accidents on past rentals')} ({problems.length})
      </h2>
      <ul className="mt-3 space-y-3">
        {problems.map((p) => (
          <li key={p.id} className="text-sm">
            <p className="font-medium text-foreground">
              {p.car.brand} {p.car.model}, {dates.full(p.occurredAt)}
              {p.estimatedCost ? `, ${count(Number(p.estimatedCost))} ${tx('MAD')}` : ''}
            </p>
            <p className="text-text-muted">{p.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CustomerProfile({ params }: { params: Promise<{ id: string }> }) {
  const tx = useTx();
  const { full: formatDate, range: formatRange } = useDates();
  const t = useTranslations('ownerPages');
  const { id } = use(params);
  const router = useRouter();
  const locale = useLocale();
  const { showToast } = useToast();
  const { data: customer, isLoading, error, refetch } = useCustomerDetail(id);
  const care = useClientCare(id);

  /** A good client has many rentals: the last five first, so the papers below are not far away. */
  const [allRentals, setAllRentals] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isBlacklistModalOpen, setIsBlacklistModalOpen] = useState(false);
  const [reason, setReason] = useState('OTHER');
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const [booking, setBooking] = useState(false);
  const [addingOld, setAddingOld] = useState(false);
  const [allOld, setAllOld] = useState(false);
  // "Photos of the licence" in a booking opens this page at the right place.
  const ready = !!customer;
  useEffect(() => {
    if (ready && window.location.hash === '#papers') document.getElementById('papers')?.scrollIntoView();
  }, [ready]);
  // The same object while the window is open, or it would start again.
  const forThisClient = useMemo(() => (customer ? { client: customer } : undefined), [customer]);

  const changeStatus = async (block: boolean) => {
    if (!customer) return;
    setIsMutating(true);
    try {
      await api.patch(`/customers/${customer.id}/${block ? 'blacklist' : 'unblacklist'}`, block ? { reason } : undefined);
      setIsBlacklistModalOpen(false);
      showToast(block ? 'warning' : 'success', t(block ? 'clientBlacklistedTitle' : 'clientReinstatedTitle'), `${fullName(customer)} ${t(block ? 'blockedFromNewBookings' : 'canBookAgain')}`);
      refetch();
    } catch (err: any) {
      const msg = err?.response?.data?.message || t('failedToChangeStatus');
      showToast('danger', t('actionFailedTitle'), Array.isArray(msg) ? msg.join(' ') : String(msg));
    } finally {
      setIsMutating(false);
    }
  };

  const handleDelete = async () => {
    if (!customer) return;
    setIsMutating(true);
    try {
      await api.delete(`/customers/${customer.id}`);
      showToast('success', t('clientRemovedTitle'), `${fullName(customer)} ${t('deletedFromDirectory')}`);
      router.push('/dashboard/customers');
    } catch (err: any) {
      const msg = err?.response?.data?.message || t('failedToDeleteClient');
      showToast('danger', t('deletionBlockedTitle'), Array.isArray(msg) ? msg.join(' ') : String(msg));
      setIsDeleteModalOpen(false);
      setIsMutating(false);
    }
  };

  // ── Loading state ─────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="space-y-8 animate-in fade-in duration-500 pb-20">
        <div className="flex items-center justify-between">
          <Skeleton className="w-40 h-4" />
          <div className="flex gap-3">
            <Skeleton className="w-24 h-9 rounded-xl" />
            <Skeleton className="w-28 h-9 rounded-xl" />
          </div>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-6 flex items-center gap-8">
          <Skeleton className="w-24 h-24 rounded-full shrink-0" />
          <div className="flex-1 space-y-3">
            <Skeleton className="w-1/2 h-7" />
            <Skeleton className="w-2/3 h-3.5" />
          </div>
          <Skeleton className="w-36 h-14 rounded-2xl" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 bg-surface border border-hairline rounded-2xl p-6">
            <SkeletonRows rows={5} />
          </div>
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  // ── Error state ───────────────────────────────────────────────────
  if (error || !customer) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 animate-in fade-in duration-500">
        <div className="w-20 h-20 rounded-3xl bg-danger/10 flex items-center justify-center border border-danger/20">
          <AlertTriangle className="w-8 h-8 text-danger" />
        </div>
        <div className="text-center">
          <p className="text-sm font-medium text-foreground">{t('clientUnreachable')}</p>
          <p className="text-xs text-text-muted mt-2 max-w-sm">{error || t('customerNotFound')}</p>
        </div>
        <div className="flex gap-3">
          <Link href="/dashboard/customers">
            <Button variant="outline">
              <ChevronLeft className="w-4 h-4 me-2" /> {t('backToDirectory')}
            </Button>
          </Link>
          <Button onClick={refetch}>
            <RefreshCw className="w-4 h-4 me-2" /> {t('retry')}
          </Button>
        </div>
      </div>
    );
  }

  const statusStyle = CUSTOMER_STATUS_STYLES[customer.status];
  const isBlacklisted = customer.status === 'BLACKLISTED';
  const whatsapp = whatsappLink(customer.phone, `${tx('Hello')} ${customer.firstName},`);
  const isVerified = !isBlacklisted && customer.documents.length > 0;

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      {/* ═══════ Breadcrumb & Actions ═══════ */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <Link href="/dashboard/customers" className="flex items-center gap-2 text-text-faint hover:text-foreground transition-colors group w-fit">
          <ChevronLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
          <span className="eyebrow">{t('clientDirectory')}</span>
        </Link>
        <div className="page-actions max-sm:w-full">
          {customer.phone && <a href={telLink(customer.phone)} className={action}><Phone className="h-4 w-4" />{tx('Call')}</a>}
          {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={action}><MessageCircle className="h-4 w-4" />WhatsApp</a>}
          <Can right="customer.manage"><Button variant="outline" onClick={() => setIsEditModalOpen(true)}><Pencil className="h-4 w-4" />{tx('Change')}</Button></Can>
          {!isBlacklisted && <Can right="booking.create"><Button onClick={() => setBooking(true)}><Plus className="h-4 w-4" />{tx('New booking')}</Button></Can>}
        </div>
      </div>

      {/* ═══════ Hero ═══════ */}
      <Card className={cn(
        'relative overflow-hidden',
        isBlacklisted && 'border border-danger/30',
      )}>
        {isBlacklisted && (
          <div className="absolute inset-x-0 top-0 h-1 bg-danger/60" />
        )}
        <div className="flex flex-col md:flex-row md:items-center gap-8 relative z-10">
          <Avatar name={fullName(customer)} size={72} verified={isVerified} className="shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">{fullName(customer)}</h1>
              <span className={cn(
                'text-xs font-medium px-2 py-0.5 rounded-md border flex items-center gap-1.5',
                statusStyle.chip,
              )}>
                <span className={cn('w-1.5 h-1.5 rounded-full', statusStyle.dot)} />
                {t(isBlacklisted ? 'blacklisted' : 'active')}
              </span>
              {isVerified && <Badge variant="trust">{t('verified')}</Badge>}
            </div>
            <div className="flex items-center gap-5 flex-wrap">
              <span className="text-xs text-text-muted flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" /> {customer.phone ? <bdi dir="ltr">{customer.phone}</bdi> : <span className="font-semibold text-warning">{tx('No phone')}</span>}
              </span>
              {customer.email && (
                <span className="text-xs text-text-muted flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" /> {customer.email}
                </span>
              )}
              <span className="text-xs text-text-muted flex items-center gap-1.5">
                <Fingerprint className="w-3.5 h-3.5" /> {hasIdNumber(customer) ? <>{tx(word(PAPER, customer.identityType))} <span className="font-mono tabular">{customer.identityNumber}</span></> : <span className="font-semibold text-warning">{tx('ID number missing')}</span>}
              </span>
              <span className="text-xs text-text-muted flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" /> {countryName(customer.nationality, locale)}
              </span>
              {customer.licenceNumber && (
                <span className="text-xs text-text-muted flex items-center gap-1.5">
                  <IdCard className="w-3.5 h-3.5" /> {tx('Driving licence')} <bdi dir="ltr" className="tabular">{customer.licenceNumber}</bdi>
                </span>
              )}
              {customer.address && (
                <span className="text-xs text-text-muted flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" /> <bdi>{customer.address}</bdi>
                </span>
              )}
            </div>
          </div>
          <div className="flex gap-12 md:border-s border-hairline md:ps-12 shrink-0">
            {customer.lifetimeSpend !== undefined && <div>
              <p className="eyebrow mb-1 md:text-end">{t('verifiedSpend')}</p>
              <p className="text-2xl font-semibold tracking-tight text-foreground md:text-end">
                <span className="font-mono tabular">{count(customer.lifetimeSpend)}</span> <span className="text-xs text-text-faint">{tx('MAD')}</span>
              </p>
            </div>}
            <div>
              <p className="eyebrow mb-1 md:text-end">{t('rentalCount')}</p>
              <p className="text-2xl font-semibold tracking-tight text-foreground md:text-end font-mono tabular">{customer.bookings.length + customer.oldRentals.length}</p>
            </div>
          </div>
        </div>
      </Card>

      {/* ═══════ Content ═══════ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Rental history */}
        <div className="lg:col-span-2 space-y-6">
          <PastProblems bookings={customer.bookings} before={customer.oldRentals.length} />
          <CardHeader className={cn('px-0', !customer.bookings.length && customer.oldRentals.length > 0 && 'hidden')}>
            <div>
              <CardTitle>{t('rentalHistory')}</CardTitle>
              <CardDescription className="mt-1">
                {customer.bookings.length} {t(customer.bookings.length !== 1 ? 'sessionsOnRecord' : 'sessionOnRecord')}
              </CardDescription>
            </div>
          </CardHeader>
          {customer.bookings.length === 0 && customer.oldRentals.length > 0 ? null : customer.bookings.length === 0 ? (
            <Card className="flex flex-col items-center gap-5 py-14 text-center">
              <AgencyImage slot="empty" alt="" ratio="1 / 1" rounded="rounded-2xl" className="w-20" />
              <div>
                <p className="font-medium text-foreground">{t('noRentalsYet')}</p>
                <p className="mx-auto mt-1 max-w-xs text-sm text-text-muted">
                  {t('noBookingHistoryDesc')}
                </p>
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              {(allRentals ? customer.bookings : customer.bookings.slice(0, 5)).map((booking) => (
                <Link key={booking.id} href={`/dashboard/bookings?booking=${booking.id}`} className="flex items-center justify-between gap-4 p-4 bg-surface border border-hairline rounded-2xl hover:bg-surface-raised transition-colors group">
                  <div className="flex items-center gap-4 min-w-0">
                    <CarPhoto
                      src={booking.car.imageUrl}
                      alt={`${booking.car.brand} ${booking.car.model}`}
                      rounded="rounded-lg"
                      className="w-16 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground transition-colors group-hover:text-primary">
                        {booking.car.brand} {booking.car.model}
                      </p>
                      <p className="text-xs text-text-faint"><bdi>{booking.car.licensePlate}</bdi></p>
                      <p className="mt-0.5 text-xs text-text-muted">
                        {formatRange(booking.startDate, booking.endDate)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <p className="text-sm font-mono tabular text-foreground hidden sm:block">
                      {count(booking.totalPrice)} <span className="text-text-faint text-xs">{tx('MAD')}</span>
                    </p>
                    <StatusChip status={booking.status as BookingStatus} />
                  </div>
                </Link>
              ))}
              {!allRentals && customer.bookings.length > 5 && (
                <Button variant="outline" className="w-full" onClick={() => setAllRentals(true)}>{tx('Show more')} ({customer.bookings.length - 5})</Button>
              )}
            </div>
          )}

          <ContactHistory id={customer.id} state={care} />

          {/* The years before CarHub: from Excel or from an old paper contract. */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-foreground">{tx('Before CarHub')}</h2>
                <p className="mt-0.5 text-sm text-text-muted">{customer.oldRentals.length ? fill(tx(customer.oldRentals.length === 1 ? '1 old rental' : '{n} old rentals'), { n: customer.oldRentals.length }) : tx('Did this client rent from you in the past?')}</p>
              </div>
              <Can right="customer.manage"><Button variant="outline" onClick={() => setAddingOld(true)}><Plus className="h-4 w-4" />{tx('Add an old rental')}</Button></Can>
            </div>
            {customer.oldRentals.length > 0 && (
              <Card className="mt-4 overflow-hidden p-0">
                <ul className="divide-y divide-hairline">{(allOld ? customer.oldRentals : customer.oldRentals.slice(0, 5)).map((r) => <OldRentalRow key={r.id} rental={r} onChanged={refetch} />)}</ul>
                {!allOld && customer.oldRentals.length > 5 && <div className="border-t border-hairline p-3 text-center"><Button variant="ghost" onClick={() => setAllOld(true)}>{tx('Show more')} ({customer.oldRentals.length - 5})</Button></div>}
              </Card>
            )}
          </section>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <ClientCareCard id={customer.id} state={care} />
          <Card>
            <div id="papers" className="scroll-mt-24" />
            <CardHeader className="mb-2 p-0">
              <div>
                <CardTitle>{tx('Licence and ID card')}</CardTitle>
                <CardDescription className="mt-1">{tx('Photos your team takes when the client comes.')}</CardDescription>
              </div>
            </CardHeader>
            <ClientPapers customer={customer} onChanged={refetch} />
          </Card>

          <VaultAccessPanel
            customerId={customer.id}
            customerName={fullName(customer)}
            customerIdentity={hasIdNumber(customer) ? `${tx(word(PAPER, customer.identityType))} ${customer.identityNumber}` : tx('ID number missing')}
          />

          <Card>
            <CardHeader className="p-0 mb-5">
              <CardTitle>{t('accountMeta')}</CardTitle>
            </CardHeader>
            <div className="space-y-4">
              {[
                { icon: History, label: t('registered'), value: formatDate(customer.createdAt) },
                ...(customer.lifetimeSpend === undefined ? [] : [{ icon: Wallet, label: t('verifiedSpend'), value: `${count(customer.lifetimeSpend)} ${tx('MAD')}` }]),
                { icon: CalendarDays, label: t('totalRentals'), value: String(customer.bookings.length + customer.oldRentals.length) },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <row.icon className="w-4 h-4 text-text-faint" />
                    <span className="eyebrow">{row.label}</span>
                  </div>
                  <span className="text-xs font-mono tabular text-foreground">{row.value}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Far from the everyday buttons, so nobody presses them by mistake. */}
      <Can right="customer.manage">
        <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-6">
          {isBlacklisted ? (
            <Can right="payment.verify"><Button onClick={() => changeStatus(false)} disabled={isMutating}><ShieldCheck className="h-4 w-4" />{t('reinstateClient')}</Button></Can>
          ) : (
            <Button variant="outline" onClick={() => setIsBlacklistModalOpen(true)} disabled={isMutating}><ShieldOff className="h-4 w-4" />{t('blacklistClient')}</Button>
          )}
          <Button variant="ghost" className="text-danger hover:bg-danger/10 hover:text-danger" onClick={() => setIsDeleteModalOpen(true)}><Trash2 className="h-4 w-4" />{t('delete')}</Button>
        </div>
      </Can>

      <NewBookingModal isOpen={booking} initial={forThisClient} onClose={() => setBooking(false)} onCreated={(id) => router.push(`/dashboard/bookings?booking=${id}`)} />

      <OldRentalForm isOpen={addingOld} client={customer} onClose={() => setAddingOld(false)} onSaved={() => refetch()} />

      <ClientForm isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} client={customer} onSaved={() => { refetch(); care.load(); }} />

      {/* ═══════ Blacklist Confirmation ═══════ */}
      <Modal
        isOpen={isBlacklistModalOpen}
        onClose={() => setIsBlacklistModalOpen(false)}
        title={t('blacklistClientModal')}
        description={t('blockFromBookings')}
        size="sm"
      >
        <div className="space-y-6">
          <div className="p-4 bg-danger/10 border border-danger/20 rounded-2xl">
            <p className="text-xs text-text-muted leading-relaxed">
              <strong className="text-foreground">{fullName(customer)}</strong> {t('blacklistWarningText')}
            </p>
          </div>
          <label className="block text-sm font-medium text-foreground">
            {tx('Reason')}
            <select value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1.5 h-12 w-full rounded-xl border border-border bg-surface px-3.5 text-foreground outline-none focus:border-primary">
              {Object.entries(BLOCK_REASON).map(([key, text]) => <option key={key} value={key}>{tx(text)}</option>)}
            </select>
            <span className="mt-1.5 block font-normal text-text-muted">{tx('Only your agency sees it.')}</span>
          </label>
          <div className="flex gap-4">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setIsBlacklistModalOpen(false)} disabled={isMutating}>
              {t('keepActive')}
            </Button>
            <Button type="button" variant="danger" className="flex-1" onClick={() => changeStatus(true)} isLoading={isMutating}>
              <ShieldOff className="w-4 h-4 me-2" />
              {isMutating ? t('blockingEllipsis') : t('confirmBlacklist')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ═══════ Delete Confirmation ═══════ */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title={t('deleteClientModal')}
        description={t('actionIsPermanent')}
        size="sm"
      >
        <div className="space-y-6">
          <div className="p-4 bg-danger/10 border border-danger/20 rounded-2xl">
            <p className="text-xs text-text-muted leading-relaxed">
              {t('deleteWarningPre')} <strong className="text-foreground">{fullName(customer)}</strong>{' '}
              {t('deleteWarningMid')}{' '}
              <strong className="text-foreground">{t('blacklistClient')}</strong> {t('deleteWarningPost')}
            </p>
          </div>
          <div className="flex gap-4">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setIsDeleteModalOpen(false)} disabled={isMutating}>
              {t('keepClient')}
            </Button>
            <Button type="button" variant="danger" className="flex-1" onClick={handleDelete} isLoading={isMutating}>
              <Trash2 className="w-4 h-4 me-2" />
              {isMutating ? t('removingEllipsis') : t('deleteForever')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
