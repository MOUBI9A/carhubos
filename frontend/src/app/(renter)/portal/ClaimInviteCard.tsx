"use client";

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import api from '@/lib/api';

type ClaimResult =
  | { kind: 'success'; agencyName: string | null }
  | { kind: 'already-linked' }
  | { kind: 'expired' }
  | { kind: 'error'; message: string }
  | null;

/**
 * Accepts either the raw invite token or a full invite link
 * (`…/portal?inviteToken=…`) pasted by the renter, and returns the token.
 */
export function normalizeInviteToken(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(/inviteToken=([^&\s#]+)/);
  if (match) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  return trimmed;
}

/**
 * Renter-side claim for a staff-issued CustomerInvite (backend PR #52,
 * stacked). Prefilled from `?inviteToken=` when the renter follows an
 * invite link to /portal; the paste field is always available so a code
 * shared any other way works too. Nothing auto-submits: linking this
 * account to an agency record is explicit, so the renter confirms with
 * the button.
 *
 * Error mapping mirrors the backend's uniform responses: 404 covers
 * unknown / expired / revoked (superseded) / already-consumed tokens, so
 * the UI says exactly that instead of guessing which one it was; 409 is
 * the already-linked-to-a-different-account conflict.
 */
export function ClaimInviteCard() {
  const t = useTranslations('renterPortal');
  const searchParams = useSearchParams();
  const [token, setToken] = useState(() => searchParams.get('inviteToken') ?? '');
  const [isClaiming, setIsClaiming] = useState(false);
  const [result, setResult] = useState<ClaimResult>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedToken = normalizeInviteToken(token);
    if (!normalizedToken) {
      setResult({ kind: 'error', message: t('claimInviteEmpty') });
      return;
    }
    setToken(normalizedToken);
    setIsClaiming(true);
    setResult(null);
    try {
      const res = await api.post<{ agencyId?: string; agencyName?: string }>(
        '/portal/claim-invite',
        { token: normalizedToken },
      );
      setResult({ kind: 'success', agencyName: res.data?.agencyName ?? null });
      setToken('');
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 409) {
        setResult({ kind: 'already-linked' });
      } else if (status === 404) {
        setResult({ kind: 'expired' });
      } else {
        const serverMessage = err?.response?.data?.message;
        const message = Array.isArray(serverMessage)
          ? serverMessage.join(' ')
          : serverMessage
            ? String(serverMessage)
            : t('claimInviteFailed');
        setResult({ kind: 'error', message });
      }
    } finally {
      setIsClaiming(false);
    }
  };

  const isSuccess = result?.kind === 'success';

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('claimInviteTitle')}</CardTitle>
        <CardDescription className="mt-1">{t('claimInviteDesc')}</CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor="claim-invite-token" className="eyebrow px-1">
            {t('claimInviteTokenLabel')}
          </label>
          <input
            id="claim-invite-token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            disabled={isClaiming || isSuccess}
            placeholder={t('claimInviteTokenPlaceholder')}
            autoComplete="off"
            className="w-full bg-surface border border-hairline rounded-xl px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
          />
        </div>

        {result?.kind === 'success' && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-success/10 border border-success/20">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-success" />
            <p className="text-xs text-success leading-relaxed">
              {result.agencyName
                ? t('claimInviteSuccessWithAgency', { agency: result.agencyName })
                : t('claimInviteSuccess')}
            </p>
          </div>
        )}
        {result?.kind === 'already-linked' && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-warning/10 border border-warning/20">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-warning" />
            <p className="text-xs text-warning leading-relaxed">{t('claimInviteAlreadyLinked')}</p>
          </div>
        )}
        {result?.kind === 'expired' && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-danger/10 border border-danger/20">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-danger" />
            <p className="text-xs text-danger leading-relaxed">{t('claimInviteExpired')}</p>
          </div>
        )}
        {result?.kind === 'error' && (
          <div className="flex items-start gap-2 px-1">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-danger" />
            <p className="text-xs text-danger">{result.message}</p>
          </div>
        )}

        {!isSuccess && (
          <Button type="submit" size="sm" className="w-full" isLoading={isClaiming} disabled={isClaiming}>
            {isClaiming ? t('claimInviteSubmitting') : t('claimInviteSubmit')}
          </Button>
        )}
      </form>
    </Card>
  );
}
