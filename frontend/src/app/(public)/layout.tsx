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

      <main className="pt-20">
        {children}
      </main>

      <footer className="border-t border-hairline py-16 bg-surface">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-12 mb-20">
            <div className="sm:col-span-2">
               <Link href="/landing" className="flex items-center gap-2 mb-6">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-raised border border-hairline">
                  <BrandMark className="h-6 w-6 text-metal" />
                </div>
                <span className="font-display text-lg text-foreground">{tc('brand')}</span>
              </Link>
              <p className="text-sm text-text-muted leading-relaxed max-w-sm">
                {tl('footerBlurb')}
              </p>
            </div>
            <div>
              <h4 className="eyebrow mb-6">{t('product')}</h4>
              <ul className="space-y-4">
                <li><Link href="/landing#features" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('features')}</Link></li>
                <li><Link href="/landing#product" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('solutions')}</Link></li>
                <li><Link href="/landing#enterprise" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('enterprise')}</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="eyebrow mb-6">{t('legalTitle')}</h4>
              <ul className="space-y-4">
                <li><Link href="/privacy" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('privacy')}</Link></li>
                <li><Link href="/terms" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('terms')}</Link></li>
                <li><Link href="/support" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('support')}</Link></li>
                <li><Link href="/account-deletion" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('accountDeletion')}</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="eyebrow mb-6">{t('getStartedSection')}</h4>
              <ul className="space-y-4">
                <li><Link href="/landing#contact" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('requestAccess')}</Link></li>
                <li><Link href="/login" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('login')}</Link></li>
                <li><Link href="/landing#contact" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('contact')}</Link></li>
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
