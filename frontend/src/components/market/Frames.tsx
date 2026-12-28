"use client";

import { photoUrl } from '@/lib/photo-size';
import { type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { CircleUserRound, MessageCircle, Phone } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { useTx } from '@/i18n/tx';
import { useAuth } from '@/lib/contexts/AuthContext';
import { mainSite } from '@/lib/hosts';
import { siteColor, telLink, whatsappLink, type AgencySite } from '@/lib/site';
import { useSiteBase } from '@/lib/site-base';
import { cn } from '@/lib/utils';

export const wrap = 'mx-auto w-full max-w-6xl px-4 sm:px-6';

/** The marketplace of CarHub: every agency together. */
export function MarketFrame({ children }: { children: ReactNode }) {
  const tx = useTx();
  const { role } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-hairline bg-surface">
        <div className={cn(wrap, 'flex h-16 items-center justify-between gap-4')}>
          <Link href="/cars" className="flex min-h-11 items-center gap-2 text-lg font-semibold">
            <BrandMark className="h-8 w-8 text-primary" />
            CarHub
          </Link>
          <div className="flex items-center gap-3 sm:gap-5">
            <Link href="/landing" className="hidden min-h-11 items-center text-sm font-semibold text-primary hover:underline sm:inline-flex">{tx('For agencies')}</Link>
            <Link href={role === 'RENTER' ? '/portal' : '/login'} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-text-muted hover:text-foreground"><CircleUserRound className="h-5 w-5" aria-hidden /><span className="max-sm:sr-only">{tx(role === 'RENTER' ? 'My page' : 'Log in')}</span></Link>
            <LocaleSwitcher className="text-sm" />
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-20 border-t border-hairline bg-surface">
        <div className={cn(wrap, 'grid gap-8 py-12 md:grid-cols-[1.4fr_1fr] md:items-center')}>
          <div>
            <p className="font-display text-2xl leading-tight text-foreground sm:text-3xl">{tx('Do you rent cars? Get your own website today.')}</p>
            <p className="mt-2 max-w-lg text-text-muted">{tx('Add your cars. Your website is ready by itself, and your free cars appear here.')}</p>
          </div>
          <div className="md:text-end">
            <Link href="/signup" className="inline-flex min-h-12 items-center rounded-xl bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90">
              {tx('Start free')}
            </Link>
          </div>
        </div>
        <div className={cn(wrap, 'flex flex-wrap gap-x-6 gap-y-2 border-t border-hairline py-5 text-sm text-text-muted')}>
          <Link href="/privacy" className="inline-flex min-h-10 items-center hover:text-foreground">{tx('Privacy')}</Link>
          <Link href="/terms" className="inline-flex min-h-10 items-center hover:text-foreground">{tx('Terms')}</Link>
          <Link href="/support" className="inline-flex min-h-10 items-center hover:text-foreground">{tx('Help')}</Link>
        </div>
      </footer>
    </div>
  );
}

/** The logo of the agency, or its first letters on its own colour. */
export function AgencyLogo({ site, size = 44 }: { site: Pick<AgencySite, 'name' | 'logoUrl'>; size?: number }) {
  if (site.logoUrl) {
    return <img src={photoUrl(site.logoUrl, 'thumb')} onError={(e) => { if (site.logoUrl && e.currentTarget.src !== site.logoUrl) e.currentTarget.src = site.logoUrl; }} alt="" width={size} height={size} className="shrink-0 rounded-xl bg-white object-contain ring-1 ring-hairline" style={{ width: size, height: size }} />;
  }
  const letters = site.name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-xl bg-primary font-bold text-primary-foreground" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {letters}
    </span>
  );
}

/** The website of one agency: its name, its colour, its cars. No other agency is ever named here. */
export function AgencyFrame({ site, children, bar = true }: { site: AgencySite; children: ReactNode; bar?: boolean }) {
  const tx = useTx();
  const chat = whatsappLink(site.businessPhone, tx('Hello, I would like to rent a car.'));
  const base = useSiteBase(site.slug);
  const home = base || '/';
  const link = 'hidden rounded-lg px-3 py-2 text-sm font-medium text-text-muted hover:text-foreground md:block';
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground" style={{ '--color-primary': siteColor(site.siteColor), '--color-ring': siteColor(site.siteColor) } as CSSProperties}>
      {site.isDemo && (
        <p className="bg-[#fff3cf] px-4 py-2 text-center text-sm font-medium text-[#5c4300]">{tx('This is an example agency, to show how CarHub works.')}</p>
      )}
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface">
        <div className={cn(wrap, 'flex h-[4.5rem] items-center justify-between gap-4')}>
          <Link href={home} className="flex min-w-0 items-center gap-3">
            <AgencyLogo site={site} />
            <span dir="auto" className="truncate text-lg font-semibold tracking-tight">{site.name}</span>
          </Link>
          <nav className="flex shrink-0 items-center gap-1">
            <Link href={`${home}#cars`} className={link}>{tx('Our cars')}</Link>
            <Link href={`${home}#about`} className={link}>{tx('The agency')}</Link>
            <LocaleSwitcher className="text-sm" />
            {chat && (
              <a href={chat} target="_blank" rel="noopener noreferrer" className="ms-3 hidden min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 sm:inline-flex">
                <MessageCircle className="h-4 w-4" />WhatsApp
              </a>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className={cn('border-t border-hairline bg-surface', !bar && 'mt-20', bar && site.businessPhone && 'pb-20 sm:pb-0')}>
        <div className={cn(wrap, 'flex flex-wrap items-center justify-between gap-4 py-6 text-sm text-text-muted')}>
          <p>{site.name}, {site.city}</p>
          {!site.hideBrand && (
            <p className="flex items-center gap-2">
              {tx('Website made with')}
              <a href={mainSite('/landing')} className="flex min-h-10 items-center gap-1.5 font-semibold text-foreground">
                <BrandMark className="h-5 w-5 text-[#6a3cc8]" />CarHub
              </a>
            </p>
          )}
        </div>
      </footer>
      {/* On a phone the two ways to talk to the agency stay under the thumb. */}
      {bar && site.businessPhone && (
        <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-3 border-t border-hairline bg-surface p-3 sm:hidden">
          <a href={telLink(site.businessPhone)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border font-semibold">
            <Phone className="h-4 w-4" />{tx('Call')}
          </a>
          {chat ? (
            <a href={chat} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground">
              <MessageCircle className="h-4 w-4" />WhatsApp
            </a>
          ) : (
            <a href="#cars" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary font-semibold text-primary-foreground">{tx('Our cars')}</a>
          )}
        </div>
      )}
    </div>
  );
}

