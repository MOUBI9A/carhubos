"use client";

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { Menu, X } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';

export default function PublicNav() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const t = useTranslations('nav');
  const tc = useTranslations('common');
  const tl = useTranslations('landing');

  const LINKS = [
    { href: '/cars', label: t('findCar') },
    { href: '#features', label: t('features') },
    { href: '#solutions', label: t('solutions') },
    { href: '#enterprise', label: t('enterprise') },
    { href: '#pricing', label: t('pricing') },
  ];

  return (
    <nav className="fixed inset-x-0 top-0 z-50 border-b border-hairline bg-surface">
      <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between">
        <Link href="/landing" onClick={close} className="flex min-h-11 items-center gap-2 text-lg font-semibold text-foreground">
          <BrandMark className="h-8 w-8 text-primary" />
          {tc('brand')}
        </Link>

        <div className="hidden md:flex items-center gap-8">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="inline-flex min-h-11 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors">
              {l.label}
            </Link>
          ))}
        </div>

        <div className="hidden md:flex items-center gap-4">
          <LocaleSwitcher variant="pills" />
          <Link href="/login">
            <Button variant="ghost" size="sm">{t('login')}</Button>
          </Link>
          <Link href="/signup">
            <Button variant="primary" size="sm">{tl('ctaStart')}</Button>
          </Link>
        </div>

        {/* Mobile hamburger */}
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? tc('closeMenu') : tc('openMenu')}
          aria-expanded={open}
          className="md:hidden flex h-11 w-11 items-center justify-center -me-2 rounded-lg text-text-muted hover:text-foreground hover:bg-surface-raised transition-colors"
        >
          {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile menu panel */}
      {open && (
        <div className="md:hidden border-t border-hairline bg-surface animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="mx-auto max-w-6xl px-6 py-5 flex flex-col">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={close}
                className="py-3.5 text-base font-medium text-text-muted hover:text-foreground border-b border-hairline transition-colors"
              >
                {l.label}
              </Link>
            ))}
            <div className="flex items-center justify-between py-4 border-b border-hairline">
              <span className="text-sm text-text-muted">{tc('language')}</span>
              <LocaleSwitcher variant="pills" />
            </div>
            <div className="flex flex-col gap-3 pt-5">
              <Link href="/login" onClick={close}>
                <Button variant="outline" className="w-full">{t('login')}</Button>
              </Link>
              <Link href="/signup" onClick={close}>
                <Button variant="primary" className="w-full">{tl('ctaStart')}</Button>
              </Link>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
