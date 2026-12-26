"use client";

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AgencyImage } from '@/components/ui/AgencyImage';
import {
  Fingerprint,
  Receipt,
  Building2,
  FileWarning,
} from 'lucide-react';
import ProductTour from './_components/ProductTour';
import WebsiteSection from './_components/WebsiteSection';
import SolutionsSection from './_components/SolutionsSection';
import PricingSection from './_components/PricingSection';
import ContactSection from './_components/ContactSection';

export default function LandingPage() {
  const t = useTranslations('landing');

  const features = [
    {
      title: t('featureTrustTitle'),
      description: t('featureTrustBody'),
      icon: Fingerprint,
      tag: t('featureTrustTag'),
    },
    {
      title: t('featureFinanceTitle'),
      description: t('featureFinanceBody'),
      icon: Receipt,
      tag: t('featureFinanceTag'),
    },
    {
      title: t('featureComplianceTitle'),
      description: t('featureComplianceBody'),
      icon: FileWarning,
      tag: t('featureComplianceTag'),
    },
    {
      title: t('featureHubTitle'),
      description: t('featureHubBody'),
      icon: Building2,
      tag: t('featureHubTag'),
    },
  ];

  return (
    <div className="flex flex-col overflow-x-hidden">
      {/* Hero Section */}
      <section className="relative pt-14 pb-20 md:pt-24 md:pb-28 overflow-hidden">
        <div className="mx-auto max-w-6xl px-6 grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <div className="animate-in fade-in slide-in-from-bottom-6 duration-1000">
            <p className="eyebrow mb-5">{t('eyebrow')}</p>
            <h1 className="display text-5xl md:text-6xl text-foreground mb-6">
              {t('heroTitle')} {t('heroAccent')}
            </h1>
            <p className="text-lg md:text-xl text-text-muted leading-relaxed max-w-xl mb-9">
              {t('heroBody')}
            </p>
            <div className="flex flex-col sm:flex-row gap-4">
              <Link href="/signup">
                <Button variant="primary" size="lg" className="w-full">{t('ctaStart')}</Button>
              </Link>
              <Link href="/demo" prefetch={false}>
                <Button variant="outline" size="lg" className="w-full">{t('ctaDemo')}</Button>
              </Link>
            </div>
            <p className="mt-4 text-sm text-text-muted">{t('ctaDemoNote')}</p>
          </div>

          <div className="relative animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-150">
            <AgencyImage
              slot="hero"
              src="/img/hero-handover.webp"
              alt=""
              ratio="4 / 3"
              eager
              sizes="(min-width: 1024px) 560px, 100vw"
              rounded="rounded-2xl"
              className="shadow-soft"
            />
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="relative py-16 md:py-24 scroll-mt-24 border-t border-hairline">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-3xl mb-14 md:mb-16">
            <p className="eyebrow mb-4">{t('featuresEyebrow')}</p>
            <h2 className="display text-4xl md:text-5xl lg:text-6xl text-foreground mb-5">
              {t('featuresTitle')}
            </h2>
            <p className="text-lg text-text-muted leading-relaxed">
              {t('featuresBody')}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-6 lg:grid-cols-4">
            {features.map((feature, i) => (
              <Card key={i} padding="lg" className="group flex h-full gap-4 max-md:p-5 md:block">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-hairline bg-surface-raised md:mb-6">
                  <feature.icon className="h-6 w-6 text-primary" strokeWidth={1.5} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-foreground mb-2">{feature.title}</h3>
                  <p className="text-sm text-text-muted leading-relaxed mb-3">{feature.description}</p>
                  <p className="eyebrow">{feature.tag}</p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <ProductTour />

      <WebsiteSection />

      <SolutionsSection />

      <PricingSection />

      <ContactSection email="support@carhub.codes" whatsapp="+212616880653" />
    </div>
  );
}
