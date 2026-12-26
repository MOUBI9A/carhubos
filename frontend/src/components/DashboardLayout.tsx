"use client";

import React from 'react';
import { useTranslations } from 'next-intl';
import { Sidebar } from './Sidebar';
import { SectionTabs } from './SectionTabs';
import { BottomBar } from './BottomBar';
import { BrandMark } from './BrandMark';
import { Demo } from './Demo';
import { NotificationBell } from './NotificationBell';
import { PhoneAppBoot, PhoneAppCard } from './PhoneApp';
import { PlanLimit } from './PlanLimit';
import { openCommandPalette } from '@/lib/search-open';
import { isClosed, navFor } from '@/lib/nav';
import { useTx } from '@/i18n/tx';
import { ImpersonationBanner } from './ImpersonationBanner';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useRouter, usePathname } from 'next/navigation';
import { Search } from 'lucide-react';

// Where to send a signed-in user who lands on an area their role can't access.
const HOME_BY_ROLE: Record<string, string> = {
  ROOT_ADMIN: '/admin',
  OWNER: '/dashboard',
  MANAGER: '/dashboard',
  AGENT: '/agent',
  RENTER: '/portal',
};

export function DashboardLayout({
  children,
  allow,
}: {
  children: React.ReactNode;
  /** If set, only these roles may view this area; others are sent to their own home. */
  allow?: string[];
}) {
  const { user, role, viewer, isLoading, isChecked } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const tc = useTranslations('common');
  const tx = useTx();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);

  // Phones: after a little scrolling the floating button keeps only its sign (see globals.css).
  React.useEffect(() => {
    let wait = 0;
    const mark = () => {
      wait = 0;
      document.documentElement.toggleAttribute('data-scrolled', window.scrollY > 120);
    };
    const onScroll = () => {
      if (!wait) wait = requestAnimationFrame(mark);
    };
    mark();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(wait);
      document.documentElement.removeAttribute('data-scrolled');
    };
  }, [pathname]);

  // The main pages get ready a moment after this one is drawn, so the menu still answers at once.
  React.useEffect(() => {
    if (!role || !isChecked) return;
    const pages = navFor(viewer).map((section) => section.pages[0].href);
    const wait = window.setTimeout(() => pages.forEach((href) => router.prefetch(href)), 3500);
    return () => window.clearTimeout(wait);
  }, [role, isChecked, viewer, router]);

  // Close the mobile drawer whenever the route changes.
  React.useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    // Wait for the answer of the server: what the browser remembers may be somebody else.
    if (isLoading || !isChecked) return;
    if (!role) {
      router.push('/login');
    } else if (role !== 'ROOT_ADMIN' && user?.isVerified === false) {
      router.push('/verify-email');
    } else if (role === 'OWNER' && user?.onboardingStatus !== 'COMPLETED') {
      router.push('/onboarding');
    } else if ((allow && !allow.includes(role)) || isClosed(viewer, pathname)) {
      router.push(HOME_BY_ROLE[role] ?? '/login');
    }
  }, [user, role, viewer, pathname, isLoading, isChecked, allow, router]);

  const blocked =
    (!role && !isLoading) ||
    (!!allow && !!role && !allow.includes(role)) ||
    isClosed(viewer, pathname) ||
    (role !== 'ROOT_ADMIN' && user?.isVerified === false) ||
    (role === 'OWNER' && user?.onboardingStatus !== 'COMPLETED');

  if (isLoading || blocked) {
    return (
      <div className="min-h-screen bg-background text-foreground lg:flex">
        <PhoneAppBoot />
        {/* The frame of the app, drawn at once: the name on top, grey shapes where the page comes. */}
        <div className="hidden lg:flex w-64 flex-col border-e border-hairline bg-surface p-6 space-y-6">
          <span className="flex items-center gap-2">
            <BrandMark className="h-6 w-6 shrink-0 text-primary" />
            <span className="text-base font-semibold tracking-tight text-foreground">{tc('brand')}</span>
          </span>
          <div className="space-y-3 pt-4">
            <div className="h-9 w-full bg-surface-raised rounded-lg animate-pulse" />
            <div className="h-9 w-full bg-surface-raised rounded-lg animate-pulse" />
            <div className="h-9 w-full bg-surface-raised rounded-lg animate-pulse" />
            <div className="h-9 w-full bg-surface-raised rounded-lg animate-pulse" />
          </div>
        </div>
        <div className="flex h-14 items-center gap-2 border-b border-hairline bg-surface px-4 lg:hidden">
          <BrandMark className="h-6 w-6 shrink-0 text-primary" />
          <span className="text-base font-semibold tracking-tight text-foreground">{tc('brand')}</span>
        </div>
        <div className="flex-1 space-y-4 p-4 lg:space-y-6 lg:p-8">
          <div className="h-8 w-48 bg-surface-raised rounded-lg animate-pulse lg:h-10" />
          <div className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-4">
            <div className="h-24 bg-surface-raised rounded-xl animate-pulse md:h-28" />
            <div className="h-24 bg-surface-raised rounded-xl animate-pulse md:h-28" />
            <div className="h-24 bg-surface-raised rounded-xl animate-pulse md:h-28" />
            <div className="hidden h-28 bg-surface-raised rounded-xl animate-pulse md:block" />
          </div>
          <div className="h-64 bg-surface-raised rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <PhoneAppBoot />
      <PlanLimit />
      <ImpersonationBanner />
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden
        />
      )}

      {/* Phones: brand on top, main pages at the bottom */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-hairline bg-surface px-4 lg:hidden">
        <span className="flex min-w-0 items-center gap-2">
          <BrandMark className="h-6 w-6 shrink-0 text-primary" />
          <span dir="auto" className="truncate text-base font-semibold tracking-tight text-foreground">
            {user?.agencyName || tc('brand')}
          </span>
        </span>
        <span className="-me-2 flex shrink-0 items-center">
          <NotificationBell />
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label={tx('Search')}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2.5 text-text-muted transition-colors hover:bg-surface-raised hover:text-foreground"
          >
            <Search className="h-5 w-5" />
          </button>
        </span>
      </header>

      <main className="relative min-h-screen overflow-x-clip px-4 pb-36 pt-4 sm:pb-28 lg:ms-64 lg:p-8">
        <div className="mx-auto max-w-[1440px]">
          <Demo />
          <SectionTabs />
          <PhoneAppCard />
          {children}
        </div>
      </main>

      <BottomBar onMenu={() => setSidebarOpen(true)} />
    </div>
  );
}
