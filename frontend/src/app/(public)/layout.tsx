'use client';

import React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import PublicNav from './_components/PublicNav';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { BrandMark } from '@/components/BrandMark';

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = useTranslations('nav');
  const tc = useTranslations('common');
  const tl = useTranslations('landing');
  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-primary/20">
      <PublicNav />

      <main className="pt-16">
        {children}
      </main>

      <footer className="border-t border-hairline bg-surface py-14">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10 mb-14">
            <div className="sm:col-span-2">
              <Link href="/landing" className="mb-4 flex min-h-11 w-fit items-center gap-2 text-lg font-semibold text-foreground">
                <BrandMark className="h-8 w-8 text-primary" />
                {tc('brand')}
              </Link>
              <p className="text-sm text-text-muted leading-relaxed max-w-sm">
                {tl('footerBlurb')}
              </p>
            </div>
            <div>
              <h4 className="eyebrow mb-3">{t('product')}</h4>
              <ul className="space-y-0.5">
                <li><Link href="/landing#features" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('features')}</Link></li>
                <li><Link href="/landing#product" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('solutions')}</Link></li>
                <li><Link href="/landing#enterprise" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('enterprise')}</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="eyebrow mb-3">{t('legalTitle')}</h4>
              <ul className="space-y-0.5">
                <li><Link href="/privacy" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('privacy')}</Link></li>
                <li><Link href="/terms" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('terms')}</Link></li>
                <li><Link href="/support" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('support')}</Link></li>
                <li><Link href="/account-deletion" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('accountDeletion')}</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="eyebrow mb-3">{t('getStartedSection')}</h4>
              <ul className="space-y-0.5">
                <li><Link href="/signup" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{tl('ctaStart')}</Link></li>
                <li><Link href="/demo" prefetch={false} className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{tl('ctaDemo')}</Link></li>
                <li><Link href="/login" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('login')}</Link></li>
                <li><Link href="/landing#contact" className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('contact')}</Link></li>
              </ul>
              <div className="mt-6">
                <LocaleSwitcher variant="pills" />
              </div>
            </div>
          </div>
          <div className="flex flex-col md:flex-row justify-between items-center pt-8 border-t border-hairline gap-4">
            <p className="eyebrow">
              {tc('allRightsReserved', { year })}
            </p>
            <div className="flex gap-8">
              <span className="eyebrow">{tc('madeInMorocco')}</span>
              <span className="eyebrow">{tc('casablanca')}</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
