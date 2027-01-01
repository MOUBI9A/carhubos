"use client";

import React, { Suspense, useEffect, useState, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  MailCheck,
  MailWarning,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  LogOut,
  Clock,
} from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';
import { Button } from '@/components/ui/Button';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { BrandMark } from '@/components/BrandMark';
import { useTx } from '@/i18n/tx';
import { mailboxFor } from '@/lib/mailbox';
import { SPACE } from '@/lib/visitor';

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const { user, refreshUser, logout } = useAuth();
  const { showToast } = useToast();
  const tx = useTx();
  /** A client has no agency to set up. The answer to the link knows it before the session does. */
  const [client, setClient] = useState(false);
  const isClient = client || user?.role === 'RENTER';
  const home = user?.role === 'OWNER' ? '/onboarding' : isClient ? '/portal' : '/dashboard';

  const [status, setStatus] = useState<
    'IDLE' | 'VERIFYING' | 'SUCCESS' | 'ALREADY_VERIFIED' | 'EXPIRED' | 'INVALID'
  >('IDLE');
  const [emailInput, setEmailInput] = useState(user?.email || '');
  const mailbox = mailboxFor(user?.email || emailInput);
  const [cooldown, setCooldown] = useState(0);
  const [isResending, setIsResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const verificationAttemptedRef = useRef(false);

  // Sync email from auth user if loaded later
  useEffect(() => {
    if (user?.email && !emailInput) {
      setEmailInput(user.email);
    }
  }, [user, emailInput]);

  // Handle countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // If a token was supplied in the URL query, verify it immediately
  useEffect(() => {
    if (!token || verificationAttemptedRef.current) return;
    verificationAttemptedRef.current = true;

    const verifyToken = async () => {
      setStatus('VERIFYING');
      try {
        const { data } = await api.post('/auth/verify-email', { token });

        if (data.verified || data.alreadyVerified) {
          const forClient = data.nextStep === 'PORTAL';
          setClient(forClient);
          setStatus(data.alreadyVerified ? 'ALREADY_VERIFIED' : 'SUCCESS');
          if (data.nextStep === 'ONBOARDING') showToast('success', tx("Email confirmed"), tx("You can now set up your agency."));
          const fresh = await refreshUser();
          setTimeout(() => {
            if (data.nextStep === 'ONBOARDING' || user?.role === 'OWNER') {
              router.push('/onboarding');
            } else if (forClient || fresh?.role === 'RENTER') {
              router.push('/portal');
            } else {
              router.push('/dashboard');
            }
          }, 1800);
        }
      } catch (err: any) {
        const errData = err?.response?.data;
        const code = errData?.code;

        if (code === 'ALREADY_VERIFIED') {
          setStatus('ALREADY_VERIFIED');
          refreshUser();
        } else if (code === 'TOKEN_EXPIRED') {
          setStatus('EXPIRED');
        } else {
          setStatus('INVALID');
        }
      }
    };

    verifyToken();
  }, [token]);

  // Confirmed on the phone or in another tab: go on from here.
  const continueIfConfirmed = async (quiet: boolean) => {
    const fresh = await refreshUser();
    if (fresh?.isVerified) {
      router.push(
        fresh.role === 'OWNER' && fresh.onboardingStatus !== 'COMPLETED'
          ? '/onboarding'
          : fresh.role === 'RENTER' ? '/portal' : '/dashboard',
      );
    } else if (!quiet) {
      showToast('info', tx("Not confirmed yet"), tx("Open the email and click the button first."));
    }
  };

  useEffect(() => {
    if (token) return;
    const onReturn = () => {
      if (document.visibilityState === 'visible') continueIfConfirmed(true);
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, [token]);

  // A typing mistake in the email: leave this account and open the form again.
  const startAgain = async () => {
    // The account came from the link of an agency: that link still works, so go back to it.
    const space = isClient ? sessionStorage.getItem(SPACE) : null;
    const again = space ? `/my/${space}` : isClient ? '/signup/client' : '/signup';
    await logout();
    router.push(again);
  };

  // Handle resend verification link
  const handleResend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (cooldown > 0 || isResending) return;

    const targetEmail = emailInput.trim() || user?.email;
    if (!targetEmail) {
      showToast('danger', tx("Email missing"), tx("Write the email of your account."));
      return;
    }

    setIsResending(true);
    setResendSuccess(false);

    try {
      const { data } = await api.post('/auth/resend-verification', {
        email: targetEmail,
      });

      if (data.alreadyVerified) {
        setStatus('ALREADY_VERIFIED');
        showToast('info', tx("Already confirmed"), tx("You can continue."));
        await refreshUser();
        return;
      }

      setCooldown(data.coolDownSeconds || 60);
      setResendSuccess(true);
      showToast('success', tx("Email sent"), tx("Look in your inbox, and in spam too."));
    } catch (err: any) {
      const errData = err?.response?.data;
      if (errData?.code === 'COOLDOWN_ACTIVE' && errData?.retryAfterSeconds) {
        setCooldown(errData.retryAfterSeconds);
        showToast('warning', tx("Please wait a moment"), `${errData.retryAfterSeconds}s`);
      } else {
        showToast('danger', tx("The email was not sent"), tx("Please try again in a few minutes."));
      }
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 relative">
      <div className="absolute top-6 start-6 flex items-center gap-2 text-foreground">
        <BrandMark className="w-7 h-7 text-primary" />
        <span className="font-display text-lg font-semibold tracking-tight">CarHub</span>
      </div>
      <div className="absolute top-6 end-6">
        <LocaleSwitcher variant="pills" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-lg bg-surface border border-hairline rounded-3xl p-8 md:p-10 shadow-2xl relative overflow-hidden"
      >
        {/* Subtle decorative glow */}
        <div className="absolute -top-24 -end-24 w-48 h-48 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

        {/* ── STATE 1: VERIFYING IN PROGRESS ── */}
        {status === 'VERIFYING' && (
          <div className="text-center py-8">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 mx-auto flex items-center justify-center mb-6">
              <RefreshCw className="w-8 h-8 text-primary animate-spin" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-foreground tracking-tight">
              {tx("Checking your link…")}
            </h1>
            <p className="text-sm text-text-muted mt-2 max-w-sm mx-auto">
              {tx("Please wait a moment.")}
            </p>
          </div>
        )}

        {/* ── STATE 2: VERIFICATION SUCCESS ── */}
        {status === 'SUCCESS' && (
          <div className="text-center py-6">
            <div className="w-16 h-16 rounded-2xl bg-success/10 border border-success/30 mx-auto flex items-center justify-center mb-6">
              <CheckCircle2 className="w-8 h-8 text-success" />
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-semibold text-foreground tracking-tight">
              {tx("Your email is confirmed")}
            </h1>
            <p className="text-sm text-text-muted mt-3 max-w-md mx-auto leading-relaxed">
              {tx(isClient ? "Your page is ready." : "Next: tell us about your agency. It takes about 3 minutes.")}
            </p>
            <div className="mt-8">
              <Button
                variant="primary"
                className="w-full justify-center py-3.5 rounded-xl font-medium"
                onClick={() => router.push(home)}
              >
                <span>{tx("Continue")}</span>
                <ArrowRight className="w-4 h-4 ms-2 rtl:rotate-180" />
              </Button>
            </div>
          </div>
        )}

        {/* ── STATE 3: ALREADY VERIFIED ── */}
        {status === 'ALREADY_VERIFIED' && (
          <div className="text-center py-6">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/25 mx-auto flex items-center justify-center mb-6">
              <CheckCircle2 className="w-8 h-8 text-primary" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-foreground tracking-tight">
              {tx("Your email is already confirmed")}
            </h1>
            <p className="text-sm text-text-muted mt-3 max-w-md mx-auto leading-relaxed">
              {tx("You can continue.")}
            </p>
            <div className="mt-8 flex flex-col gap-3">
              <Button
                variant="primary"
                className="w-full justify-center py-3.5 rounded-xl font-medium"
                onClick={() => router.push(home)}
              >
                <span>{tx("Continue")}</span>
                <ArrowRight className="w-4 h-4 ms-2 rtl:rotate-180" />
              </Button>
            </div>
          </div>
        )}

        {/* ── STATE 4: EXPIRED OR INVALID TOKEN ── */}
        {(status === 'EXPIRED' || status === 'INVALID') && (
          <div className="text-center py-6">
            <div className="w-16 h-16 rounded-2xl bg-warning/10 border border-warning/25 mx-auto flex items-center justify-center mb-6">
              <MailWarning className="w-8 h-8 text-warning" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-foreground tracking-tight">
              {status === 'EXPIRED' ? tx("This link is too old") : tx("This link does not work")}
            </h1>
            <p className="text-sm text-text-muted mt-3 max-w-md mx-auto leading-relaxed">
              {status === 'EXPIRED'
                ? tx("A link works for 24 hours. Ask for a new one below.")
                : tx("Maybe you already used it, or a newer email was sent. Ask for a new link below.")}
            </p>

            <div className="mt-8 p-5 rounded-2xl bg-surface-raised border border-hairline text-start">
              <label htmlFor="email-page-1" className="text-xs font-semibold text-text-muted block mb-2">
                {tx("Your email")}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input id="email-page-1"
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="nom@agence.ma"
                  className="flex-1 bg-surface border border-hairline rounded-xl px-4 py-2.5 text-sm text-foreground placeholder:text-text-faint outline-none focus:border-primary"
                />
                <Button
                  variant="primary"
                  onClick={handleResend}
                  disabled={cooldown > 0 || isResending}
                  className="rounded-xl px-5 py-2.5 font-medium whitespace-nowrap justify-center"
                >
                  {isResending ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : cooldown > 0 ? (
                    <span className="flex items-center gap-1.5 text-xs">
                      <Clock className="w-3.5 h-3.5" /> {cooldown}s
                    </span>
                  ) : (
                    tx("Send a new link")
                  )}
                </Button>
              </div>
              {resendSuccess && (
                <p className="text-xs text-success mt-2.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {tx("Email sent")}. {tx("Look in your inbox, and in spam too.")}
                </p>
              )}
            </div>

            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => logout()}
                className="inline-flex items-center gap-1.5 text-xs text-text-faint hover:text-foreground transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                {tx("Use another account")}
              </button>
            </div>
          </div>
        )}

        {/* ── STATE 5: DEFAULT WAITING / "CHECK YOUR INBOX" ── */}
        {status === 'IDLE' && (
          <div>
            <div className="text-center mb-8">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 mx-auto flex items-center justify-center mb-5">
                <MailCheck className="w-8 h-8 text-primary" />
              </div>
              <h1 className="font-display text-2xl md:text-3xl font-semibold text-foreground tracking-tight">
                {tx("Confirm your email")}
              </h1>
              <p className="text-sm text-text-muted mt-3 leading-relaxed max-w-sm mx-auto">
                {tx("We sent an email to:")}
              </p>
              <div className="inline-block mt-2 px-3.5 py-1.5 rounded-lg bg-surface-raised border border-hairline text-sm font-semibold text-foreground">
                {user?.email || emailInput || tx("your email address")}
              </div>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-surface-raised/70 border border-hairline text-sm text-text-muted leading-relaxed space-y-2">
                <p>{tx(isClient ? "Open the email and click the button. Then your page opens." : "Open the email and click the button. Then you can set up your agency.")}</p>
                <p className="font-medium text-foreground">{tx("You do not see it? Look in your spam folder.")}</p>
                <p>{tx("The link works for 24 hours.")}</p>
              </div>

              {resendSuccess && (
                <div className="p-3.5 rounded-xl bg-success/10 border border-success/20 text-xs text-success flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{tx("Email sent")}. {tx("Look in your inbox, and in spam too.")}</span>
                </div>
              )}

              <div className="space-y-2 pt-2">
                {mailbox && (
                  <a href={mailbox.url} target="_blank" rel="noreferrer" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-action px-5 py-3 text-sm font-semibold text-action-foreground shadow-sm transition-colors hover:bg-action-hover">
                    <MailCheck className="w-4 h-4" /> {tx("Open my email")} ({mailbox.name})
                  </a>
                )}
                <Button
                  variant={mailbox ? 'outline' : 'primary'}
                  onClick={handleResend}
                  disabled={cooldown > 0 || isResending}
                  className="w-full justify-center py-3.5 rounded-xl font-medium"
                >
                  {isResending ? (
                    <RefreshCw className="w-4 h-4 animate-spin ms-2" />
                  ) : cooldown > 0 ? (
                    <span className="flex items-center gap-2">
                      <Clock className="w-4 h-4" /> {tx("Send again in")} {cooldown}s
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <RefreshCw className="w-4 h-4" /> {tx("Send the email again")}
                    </span>
                  )}
                </Button>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-hairline">
                <button
                  type="button"
                  onClick={() => continueIfConfirmed(false)}
                  className="text-xs text-text-muted hover:text-foreground transition-colors underline underline-offset-4"
                >
                  {tx("I already confirmed")}
                </button>
                <button
                  type="button"
                  onClick={startAgain}
                  className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-foreground transition-colors underline underline-offset-4"
                >
                  {tx("Wrong email? Start again")}
                </button>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
