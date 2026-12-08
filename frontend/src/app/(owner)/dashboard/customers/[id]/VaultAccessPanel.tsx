"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Lock, RefreshCw, ShieldCheck, Link2Off, Download, Loader2, AlertTriangle, Copy, Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';

const CONSENT_SCOPE_OPTIONS = [
  { value: 'CIN_FRONT', label: 'National ID — Front' },
  { value: 'CIN_BACK', label: 'National ID — Back' },
  { value: 'DRIVING_LICENSE', label: 'Driving License' },
  { value: 'PASSPORT', label: 'Passport' },
] as const;

interface ConsentedDocument {
  id: string;
  type: string;
  label: string | null;
  storagePath: string | null;
  verified: boolean;
}

interface AccessGranted {
  grantId: string;
  scope: string[];
  expiresAt: string;
  documents: ConsentedDocument[];
}

type AccessState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'no-access' }
  | { kind: 'granted'; data: AccessGranted }
  | { kind: 'error'; message: string };

function formatExpiry(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return days <= 1 ? 'Expires today' : `Expires in ${days} days`;
}

function scopeLabel(type: string): string {
  return CONSENT_SCOPE_OPTIONS.find((o) => o.value === type)?.label ?? type;
}

function storageKey(customerId: string): string {
  return `fider:vault-consent-renter:${customerId}`;
}

/**
 * Consent-gated Vault viewer, embedded in the customer detail page.
 *
 * Linking (replaces the old localStorage/QR bridge): staff mint a real
 * invite via `POST /customers/:id/invite` (backend PR #52, stacked) and
 * share the one-time link themselves; the renter claims it from their
 * portal (`POST /portal/claim-invite`), which sets `Customer.userId`
 * server-side. The customer detail page passes that linked user id in as
 * `linkedRenterUserId`, and the consent viewing below keys off it.
 *
 * Legacy read only: a renterUserId cached in localStorage by the old QR
 * bridge is still honoured so previously bridged consent viewing keeps
 * working until the server link supersedes it — but staff can no longer
 * create that bridge here (no QR entry, no localStorage write on the
 * invite path), and an invite token is never persisted client-side (only
 * its hash exists server-side; the plaintext link is shown once).
 */
export function VaultAccessPanel({
  customerId,
  customerName,
  customerIdentity,
  linkedRenterUserId,
}: {
  customerId: string;
  customerName: string;
  customerIdentity: string;
  linkedRenterUserId?: string | null;
}) {
  const t = useTranslations('ownerPages');
  const { showToast } = useToast();
  const [renterUserId, setRenterUserId] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<{ token: string; expiresAt?: string } | null>(null);
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [access, setAccess] = useState<AccessState>({ kind: 'idle' });
  const [viewingDocId, setViewingDocId] = useState<string | null>(null);

  useEffect(() => {
    if (linkedRenterUserId) {
      setRenterUserId(linkedRenterUserId);
      return;
    }
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem(storageKey(customerId)) : null;
    setRenterUserId(stored);
  }, [customerId, linkedRenterUserId]);

  const checkAccess = useCallback(async (uid: string) => {
    setAccess({ kind: 'loading' });
    try {
      const res = await api.get<AccessGranted>(`/agency/consent/documents/${uid}`);
      setAccess({ kind: 'granted', data: res.data });
    } catch (err: any) {
      if (err?.response?.status === 403) {
        setAccess({ kind: 'no-access' });
      } else {
        setAccess({
          kind: 'error',
          message: err?.response?.data?.message || 'Could not check document access.',
        });
      }
    }
  }, []);

  useEffect(() => {
    if (renterUserId) checkAccess(renterUserId);
  }, [renterUserId, checkAccess]);

  const inviteLink = createdInvite
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/portal?inviteToken=${encodeURIComponent(createdInvite.token)}`
    : '';

  const handleCreateInvite = async () => {
    setIsCreatingInvite(true);
    setInviteError(null);
    try {
      const res = await api.post<{ token: string; expiresAt?: string }>(
        `/customers/${customerId}/invite`,
      );
      setCreatedInvite({ token: res.data.token, expiresAt: res.data.expiresAt });
      setInviteCopied(false);
      showToast('success', t('customerInviteCreatedTitle'), t('customerInviteCreatedDesc'));
    } catch (err: any) {
      const status = err?.response?.status;
      const serverMessage = err?.response?.data?.message;
      const fallbackMessage = Array.isArray(serverMessage)
        ? serverMessage.join(' ')
        : serverMessage
          ? String(serverMessage)
          : null;
      const message =
        status === 409
          ? t('customerInviteAlreadyLinked')
          : status === 404
            ? t('customerInviteNotFound')
            : fallbackMessage || t('customerInviteFailed');
      setInviteError(message);
      // Never leave a previously shown link on screen after a failed
      // (re-)issue — it may have been superseded by the failed attempt's
      // server state, so staff must not share a stale token.
      setCreatedInvite(null);
      setInviteCopied(false);
    } finally {
      setIsCreatingInvite(false);
    }
  };

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setInviteCopied(true);
      setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      setInviteError(t('customerInviteCopyFailed'));
    }
  };

  const handleUnlink = () => {
    window.localStorage.removeItem(storageKey(customerId));
    setRenterUserId(null);
    setAccess({ kind: 'idle' });
    setCreatedInvite(null);
    setInviteError(null);
    setInviteCopied(false);
  };

  const handleViewDocument = async (doc: ConsentedDocument) => {
    if (!renterUserId || !doc.storagePath) return;
    setViewingDocId(doc.id);
    try {
      const res = await api.get<{ url: string }>(
        `/agency/consent/documents/${renterUserId}/${doc.id}/download-url`,
      );
      window.open(res.data.url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      showToast(
        'danger',
        'View Failed',
        err?.response?.data?.message || 'Could not generate a download link.',
      );
    } finally {
      setViewingDocId(null);
    }
  };

  const inviteSection = (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-semibold text-foreground">{t('customerInviteTitle')}</p>
        <p className="text-xs text-text-muted mt-1 leading-relaxed">{t('customerInviteDesc')}</p>
      </div>

      {createdInvite && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <p className="eyebrow px-1">{t('customerInviteLinkLabel')}</p>
            <div className="flex items-stretch gap-2">
              <input
                readOnly
                value={inviteLink}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 bg-surface border border-hairline rounded-xl px-3.5 py-2.5 text-xs font-mono text-foreground outline-none placeholder:text-text-faint"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={handleCopyInviteLink}
              >
                {inviteCopied ? <Check className="w-3.5 h-3.5 me-1.5" /> : <Copy className="w-3.5 h-3.5 me-1.5" />}
                {inviteCopied ? t('customerInviteCopied') : t('customerInviteCopyLink')}
              </Button>
            </div>
          </div>
          <p className="text-[11px] text-warning leading-relaxed px-1">
            {t('customerInviteOnceNote')}
            {createdInvite.expiresAt && (
              <>
                {' '}
                {t('customerInviteExpiresOn', {
                  date: new Date(createdInvite.expiresAt).toLocaleDateString(),
                })}
                .
              </>
            )}
          </p>
        </div>
      )}

      {inviteError && (
        <div className="flex items-start gap-2 px-1">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-danger" />
          <p className="text-xs text-danger">{inviteError}</p>
        </div>
      )}

      <Button
        type="button"
        size="sm"
        className="w-full"
        isLoading={isCreatingInvite}
        disabled={isCreatingInvite}
        onClick={handleCreateInvite}
      >
        {isCreatingInvite
          ? t('customerInviteCreating')
          : createdInvite
            ? t('customerInviteReissue')
            : t('customerInviteCreate')}
      </Button>
      <p className="text-[11px] text-text-faint leading-relaxed px-1">
        {t('customerInviteSupersedeNote')}
      </p>
    </div>
  );

  return (
    <Card>
      <CardHeader className="p-0 mb-5 items-start">
        <div>
          <CardTitle>Digital vault access</CardTitle>
          <CardDescription className="mt-1">Consent-gated documents from the renter&apos;s own portal</CardDescription>
        </div>
        {renterUserId && (
          <Button variant="ghost" size="sm" onClick={handleUnlink} aria-label="Unlink renter">
            <Link2Off className="w-3.5 h-3.5" />
          </Button>
        )}
      </CardHeader>

      {renterUserId && !linkedRenterUserId && (
        <div className="flex items-start gap-2.5 p-3 mb-4 rounded-xl bg-warning/10 border border-warning/20">
          <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
          <p className="text-[11px] text-warning leading-relaxed">
            Fider cannot verify a Trust Vault code belongs to this client — confirm the renter's identity matches{' '}
            <strong className="font-semibold">{customerName}</strong> ({customerIdentity}) in person before relying on
            any documents shown below.
          </p>
        </div>
      )}

      {!renterUserId ? (
        inviteSection
      ) : access.kind === 'loading' ? (
        <SkeletonRows rows={2} />
      ) : access.kind === 'no-access' ? (
        <div className="space-y-4">
          <EmptyState
            icon={Lock}
            title="No active consent"
            description="Either the renter hasn't approved this request yet, or it expired. They approve access from their own portal."
            action={
              <Button variant="outline" size="sm" onClick={() => checkAccess(renterUserId)}>
                <RefreshCw className="w-3.5 h-3.5 me-1.5" /> Refresh
              </Button>
            }
          />
        </div>
      ) : access.kind === 'error' ? (
        <div className="text-center py-6">
          <p className="text-sm text-danger">{access.message}</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => checkAccess(renterUserId)}>
            Retry
          </Button>
        </div>
      ) : access.kind === 'granted' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-success text-[11px] font-semibold uppercase tracking-wide">
            <ShieldCheck className="w-3.5 h-3.5" /> {formatExpiry(access.data.expiresAt)}
          </div>
          {access.data.documents.length === 0 ? (
            <div className="flex items-start gap-3 py-1 text-text-faint">
              <FileText className="w-5 h-5 shrink-0" />
              <p className="text-xs font-medium">No documents in the consented scope yet.</p>
            </div>
          ) : (
            access.data.documents.map((doc) => (
              <div key={doc.id} className="flex items-center gap-3 p-3 rounded-xl bg-surface border border-hairline">
                <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground truncate">
                    {doc.label ?? scopeLabel(doc.type)}
                  </p>
                  <p className="eyebrow truncate mt-0.5">{scopeLabel(doc.type)}</p>
                </div>
                {doc.storagePath && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-8 h-8 p-0 shrink-0"
                    disabled={viewingDocId === doc.id}
                    onClick={() => handleViewDocument(doc)}
                    aria-label={`View ${doc.label ?? scopeLabel(doc.type)} file`}
                  >
                    {viewingDocId === doc.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-text-muted" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-text-muted" />
                    )}
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      ) : null}
    </Card>
  );
}
