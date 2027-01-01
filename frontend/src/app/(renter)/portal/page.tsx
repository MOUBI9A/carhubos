"use client";

import { listed } from '@/i18n/count';
import { MyAdvantages } from './MyAdvantages';
import { MyInfo } from './MyInfo';
import { NextRental } from './NextRental';
import { useEffect, useMemo, useState } from 'react';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Skeleton, SkeletonRows } from '@/components/ui/Skeleton';
import {
  ShieldCheck,
  Bell,
  Info,
  RefreshCw,
  AlertTriangle,
  FileText,
  Lock,
  Upload,
  Download,
  Trash2,
  Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/contexts/ToastContext';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/lib/useFormat';
import api from '@/lib/api';
import {
  usePortalMe,
  usePortalConsent,
  usePortalNotifications,
  usePortalDocuments,
} from './usePortalData';
import { UploadDocumentModal } from './UploadDocumentModal';
import { AccessAsk, AccessList } from './AccessRequests';
import {
  RISK_LEVEL_STYLES,
  RISK_LEVEL_KEYS,
  type ConsentGrant,
  type PortalNotification,
  type RenterDocument,
} from './types';
import { useTx } from '@/i18n/tx';
import { niceDays, useDates } from '@/lib/useDates';
import { useAuth } from '@/lib/contexts/AuthContext';
import { PAPER, word } from '@/lib/words';

export default function RenterPortal() {
  const tx = useTx();
  const { user } = useAuth();
  const t = useTranslations('renterPortal');
  const { showToast } = useToast();
  const { me, isLoading: meLoading, error: meError, refetch: refetchMe } = usePortalMe();
  const {
    grants,
    isLoading: consentLoading,
    error: consentError,
    refetch: refetchConsent,
  } = usePortalConsent();
  const {
    notifications,
    setNotifications,
    isLoading: notifLoading,
    error: notifError,
    refetch: refetchNotifications,
  } = usePortalNotifications();
  const {
    documents,
    isLoading: docsLoading,
    error: docsError,
    refetch: refetchDocs,
  } = usePortalDocuments();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isUploadDocOpen, setIsUploadDocOpen] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [viewingDocId, setViewingDocId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<RenterDocument | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pendingGrants = useMemo(() => grants.filter((g) => g.status === 'PENDING'), [grants]);
  const otherGrants = useMemo(() => grants.filter((g) => g.status !== 'PENDING'), [grants]);

  // Close the notifications dropdown on Escape.
  useEffect(() => {
    if (!isNotifOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsNotifOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isNotifOpen]);

  const handleApprove = async (grant: ConsentGrant) => {
    setActingId(grant.id);
    try {
      await api.post(`/portal/consent/${grant.id}/approve`);
      showToast(
        'success',
        t('accessApprovedTitle'),
        `${grant.agencyName ?? t('unknownAgency')} ${t('canNowView')} ${listed(grant.scope.map((s) => tx(word(PAPER, s))))} ${t('for7Days')}`,
      );
      await refetchConsent();
    } catch (err: any) {
      showToast('danger', t('approveFailedTitle'), err?.response?.data?.message || t('couldNotApprove'));
    } finally {
      setActingId(null);
    }
  };

  const handleDenyOrRevoke = async (grant: ConsentGrant) => {
    const wasPending = grant.status === 'PENDING';
    setActingId(grant.id);
    try {
      await api.post(`/portal/consent/${grant.id}/revoke`);
      showToast(
        'success',
        wasPending ? t('requestDeniedTitle') : t('accessRevokedTitle'),
        `${grant.agencyName ?? t('unknownAgency')} ${t('noLongerHasAccess')}`,
      );
      await refetchConsent();
    } catch (err: any) {
      showToast('danger', t('actionFailedTitle'), err?.response?.data?.message || t('couldNotUpdateGrant'));
    } finally {
      setActingId(null);
    }
  };

  const handleMarkRead = async (notif: PortalNotification) => {
    if (notif.read) return;
    setMarkingId(notif.id);
    setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)));
    try {
      await api.patch(`/portal/notifications/${notif.id}/read`);
    } catch (err: any) {
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: false } : n)));
      showToast('danger', t('failedTitle'), err?.response?.data?.message || t('couldNotMarkRead'));
    } finally {
      setMarkingId(null);
    }
  };

  const handleDocumentUploaded = () => {
    setIsUploadDocOpen(false);
    showToast('success', t('documentUploadedTitle'), t('fileAddedToVault'));
    refetchDocs();
  };

  const handleViewDocument = async (doc: RenterDocument) => {
    if (!doc.storagePath) return;
    setViewingDocId(doc.id);
    try {
      const res = await api.get<{ url: string }>(`/portal/documents/${doc.id}/download-url`);
      window.open(res.data.url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      const msg =
        err?.response?.status === 503
          ? t('vaultNotConfigured')
          : err?.response?.data?.message || t('couldNotGenerateLink');
      showToast('danger', t('viewFailedTitle'), msg);
    } finally {
      setViewingDocId(null);
    }
  };

  const removeDocument = async () => {
    if (!removing) return;
    setViewingDocId(removing.id);
    try {
      await api.delete(`/portal/documents/${removing.id}`);
      setRemoving(null);
      showToast('success', tx('The document is deleted'), '');
      await refetchDocs();
    } catch {
      showToast('danger', tx('Not deleted'), tx('Please try again.'));
    } finally {
      setViewingDocId(null);
    }
  };

  return (
    <div className="space-y-8 pb-20">
      {/* ═══════ Header ═══════ */}
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('Hello')}{user?.name ? `${tx(',')} ${user.name.split(' ')[0]}` : ''}</h1>
          <p className="mt-1.5 flex items-center gap-2 text-sm text-text-muted">
            {meLoading ? (
              <span className="inline-block w-40 h-3 bg-surface rounded animate-pulse" />
            ) : me?.isVerified ? (
              <>
                <span className="h-2 w-2 shrink-0 rounded-full bg-success" />
                {tx('Email confirmed')}
              </>
            ) : (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-text-faint/50" />
                {tx('Email not confirmed yet')}
              </>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {/* Notification bell */}
          <div className="relative">
            <button
              onClick={() => setIsNotifOpen((o) => !o)}
              aria-label={unreadCount > 0 ? `${t('notifications')}, ${unreadCount} ${t('unread')}` : t('notifications')}
              aria-expanded={isNotifOpen}
              className="relative w-11 h-11 rounded-xl glass flex items-center justify-center text-text-muted hover:text-foreground transition-colors"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-xs font-semibold flex items-center justify-center border-2 border-background">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {isNotifOpen && (
              <>
                <button
                  className="fixed inset-0 z-40 cursor-default"
                  onClick={() => setIsNotifOpen(false)}
                  aria-label={t('close')}
                />
                <div
                  role="dialog"
                  aria-label={t('notifications')}
                  className="fixed inset-x-4 top-20 sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-96 max-h-[70vh] overflow-y-auto glass rounded-2xl shadow-2xl z-50 animate-in fade-in slide-in-from-top-2 duration-200"
                >
                  <div className="p-4 border-b border-hairline flex items-center justify-between sticky top-0 bg-surface-raised">
                    <p className="eyebrow">{t('notifications')}</p>
                    {unreadCount > 0 && (
                      <span className="text-xs font-semibold text-primary">{unreadCount} {t('unread')}</span>
                    )}
                  </div>
                  {notifLoading ? (
                    <div className="p-4">
                      <SkeletonRows rows={3} />
                    </div>
                  ) : notifError ? (
                    <div className="p-6 text-center">
                      <p className="text-xs text-text-faint">{notifError}</p>
                      <Button variant="ghost" size="sm" className="mt-2" onClick={refetchNotifications}>
                        <RefreshCw className="w-3 h-3 me-1.5" /> {t('retry')}
                      </Button>
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="p-8 text-center">
                      <div className="w-12 h-12 rounded-2xl bg-surface border border-hairline flex items-center justify-center mx-auto mb-3">
                        <Bell className="w-5 h-5 text-text-faint" />
                      </div>
                      <p className="text-xs text-text-faint font-medium">{t('caughtUp')}</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-hairline">
                      {notifications.map((n) => (
                        <NotificationRow
                          key={n.id}
                          notification={n}
                          busy={markingId === n.id}
                          onRead={() => handleMarkRead(n)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {pendingGrants.map((g) => (
        <AccessAsk key={g.id} grant={g} busy={actingId === g.id} onYes={() => handleApprove(g)} onNo={() => handleDenyOrRevoke(g)} />
      ))}

      <NextRental />
      <MyAdvantages />
      <MyInfo />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* ═══════ Column 1 — Profile / Trust / QR ═══════ */}
        <div className="contents">
          {meLoading ? (
            <>
              <Card className="space-y-4">
                <div className="flex items-center gap-4">
                  <Skeleton className="w-14 h-14 rounded-full shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="w-2/3 h-4" />
                    <Skeleton className="w-1/2 h-3" />
                  </div>
                </div>
              </Card>
              <Card className="space-y-3">
                <Skeleton className="w-1/3 h-3" />
                <Skeleton className="w-2/3 h-8" />
                <Skeleton className="w-full h-1.5 rounded-full" />
              </Card>
            </>
          ) : meError ? (
            <Card>
              <SectionError message={meError} onRetry={refetchMe} />
            </Card>
          ) : (
            <>
              {/* Trust summary card */}
              <Card>
                <CardHeader>
                  <CardTitle>{t('trustNetwork')}</CardTitle>
                </CardHeader>
                {me?.trustSummary.linked ? (
                  <>
                    <div className="flex items-end justify-between gap-3 mb-4">
                      <div>
                        <p className="text-3xl font-semibold tracking-tight text-foreground">
                          <span className="font-mono tabular">{me.trustSummary.globalScore.toFixed(1)}</span>
                          <span className="text-sm text-text-faint font-normal">/5</span>
                        </p>
                        <p className="eyebrow mt-1">
                          {me.trustSummary.reviewCount} {t(me.trustSummary.reviewCount !== 1 ? 'reviewsAcrossAgencies' : 'reviewAcrossAgencies')}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold  border',
                          RISK_LEVEL_STYLES[me.trustSummary.riskLevel].chip,
                        )}
                      >
                        {t(RISK_LEVEL_KEYS[me.trustSummary.riskLevel])}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-surface rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full transition-all"
                        style={{ width: `${Math.min(100, (me.trustSummary.globalScore / 5) * 100)}%` }}
                      />
                    </div>
                  </>
                ) : (
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-surface border border-hairline flex items-center justify-center shrink-0">
                      <Info className="w-4 h-4 text-text-faint" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">{t('noNetworkHistory')}</p>
                      <p className="text-xs text-text-faint mt-1 leading-relaxed">
                        {t('noNetworkHistoryDesc')}
                      </p>
                    </div>
                  </div>
                )}
              </Card>
            </>
          )}

          {/* Vault documents — its own loading state, so a slow docs fetch never
              blanks the profile / trust / QR cards above it. */}
          <Card>
            <CardHeader>
              <CardTitle>{t('documents')}</CardTitle>
              <Button size="sm" variant="outline" onClick={() => setIsUploadDocOpen(true)}>
                <Upload className="w-3.5 h-3.5 me-1.5" />
                {t('uploadAction')}
              </Button>
            </CardHeader>
            {docsLoading ? (
              <SkeletonRows rows={2} />
            ) : docsError ? (
              <SectionError message={docsError} onRetry={refetchDocs} />
            ) : documents.length === 0 ? (
              <div className="flex items-start gap-3 py-1 text-text-faint">
                <FileText className="w-5 h-5 shrink-0" />
                <p className="text-xs font-medium">{t('noDocuments')}</p>
              </div>
            ) : (
              <div className="space-y-2">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center gap-3 p-3 rounded-xl bg-surface border border-hairline"
                  >
                    <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{tx(word(PAPER, doc.type))}</p>
                      {doc.label && doc.label !== word(PAPER, doc.type) && <p dir="auto" className="mt-0.5 truncate text-sm text-text-muted">{doc.label}</p>}
                    </div>
                    {doc.storagePath && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-8 h-8 p-0 shrink-0"
                        disabled={viewingDocId === doc.id}
                        onClick={() => handleViewDocument(doc)}
                        aria-label={`${tx('Open')} ${doc.label ?? tx(word(PAPER, doc.type))}`}
                      >
                        {viewingDocId === doc.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-text-muted" />
                        ) : (
                          <Download className="w-3.5 h-3.5 text-text-muted" />
                        )}
                      </Button>
                    )}
                    {doc.verified ? (
                      <span className="shrink-0 flex items-center gap-1 text-xs font-semibold text-success">
                        <ShieldCheck className="w-3.5 h-3.5" /> {t('docVerified')}
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs font-semibold text-text-faint">
                        {t('docPending')}
                      </span>
                    )}
                    <button type="button" onClick={() => setRemoving(doc)} aria-label={`${tx('Delete')} ${doc.label ?? tx(word(PAPER, doc.type))}`} className="-me-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
                <div className="flex items-center gap-2 pt-2 text-text-faint">
                  <Lock className="w-3 h-3 shrink-0" />
                  <p className="text-xs font-medium leading-relaxed">
                    {t('privateDocsNote')}
                  </p>
                </div>
              </div>
            )}
          </Card>
        </div>

        <Card>
          <CardHeader className="items-start">
            <div>
              <CardTitle>{tx('Who sees my documents')}</CardTitle>
              {otherGrants.length > 0 && <CardDescription className="mt-1 text-sm">{t('consentControlNote')}</CardDescription>}
            </div>
          </CardHeader>
          {consentLoading ? <SkeletonRows rows={2} /> : consentError ? <SectionError message={consentError} onRetry={refetchConsent} /> : <AccessList grants={otherGrants} actingId={actingId} onStop={handleDenyOrRevoke} />}
        </Card>
      </div>

      <Modal isOpen={!!removing} onClose={() => setRemoving(null)} size="sm" title={tx('Delete this document?')} description={removing ? tx(word(PAPER, removing.type)) : undefined}>
        <p className="text-sm text-text-muted">{tx('The photo is deleted from CarHub. Agencies cannot open it any more.')}</p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={() => setRemoving(null)}>{tx('Go back')}</Button>
          <Button variant="danger" isLoading={!!viewingDocId} onClick={removeDocument}>{tx('Delete')}</Button>
        </div>
      </Modal>

      <UploadDocumentModal
        isOpen={isUploadDocOpen}
        onClose={() => setIsUploadDocOpen(false)}
        onUploaded={handleDocumentUploaded}
      />
    </div>
  );
}

// ── Local presentational helpers ────────────────────────────────────────────

function SectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations('renterPortal');
  return (
    <div className="flex flex-col items-center text-center gap-3 py-10">
      <div className="w-12 h-12 rounded-2xl bg-danger/10 flex items-center justify-center border border-danger/20">
        <AlertTriangle className="w-5 h-5 text-danger" />
      </div>
      <p className="text-xs font-medium text-text-faint max-w-xs">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw className="w-3.5 h-3.5 me-2" /> {t('retry')}
      </Button>
    </div>
  );
}

/** The words of the bell, in the language of the page. */
const NEWS: Record<string, string> = {
  CONSENT_REQUESTED: 'An agency asks for your documents',
  EXTENSION_ACCEPTED: 'You can keep the car longer',
  EXTENSION_REFUSED: 'The agency cannot give you more days',
  BOOKING_CHANGED: 'The agency changed your booking',
  BOOKING_APPROVED: 'Your booking is confirmed',
  BOOKING_CANCELLED: 'Your booking is cancelled',
  REQUEST_DECLINED: 'The agency cannot give you this car',
};

function NotificationRow({
  notification,
  busy,
  onRead,
}: {
  notification: PortalNotification;
  busy: boolean;
  onRead: () => void;
}) {
  const tx = useTx();
  const t = useTranslations('renterPortal');
  const { dateTime } = useFormat();
  const dates = useDates();
  return (
    <button
      onClick={onRead}
      disabled={notification.read || busy}
      className={cn(
        'w-full text-start p-4 flex items-start gap-3 transition-colors hover:bg-surface-raised disabled:cursor-default disabled:hover:bg-transparent',
        !notification.read && 'bg-primary/[0.06]',
      )}
    >
      <span
        className={cn('w-1.5 h-1.5 rounded-full mt-1.5 shrink-0', notification.read ? 'bg-transparent' : 'bg-primary')}
      />
      <div className="flex-1 min-w-0">
        <p className={cn('text-sm font-semibold', notification.read ? 'text-text-muted' : 'text-foreground')}>
          {tx(NEWS[notification.type] ?? notification.title)}
        </p>
        {notification.body && (
          <p dir="auto" className="mt-0.5 text-sm text-text-muted">{niceDays(notification.body, dates.medium)}</p>
        )}
        <p className="eyebrow mt-1">
          {dateTime(notification.createdAt)}
        </p>
      </div>
      {!notification.read && !busy && (
        <span className="text-xs font-semibold text-primary shrink-0 mt-1">
          {t('markRead')}
        </span>
      )}
      {busy && (
        <div className="w-3 h-3 border-2 border-hairline border-t-text-muted rounded-full animate-spin shrink-0 mt-1" />
      )}
    </button>
  );
}
