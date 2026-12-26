"use client";

import { useState } from 'react';
import { IntentLink as Link } from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { CircleHelp, LogOut, Search, X } from 'lucide-react';
import { useAuth } from '@/lib/contexts/AuthContext';
import { AccountModal } from '@/components/AccountWindow';
import { Avatar } from '@/components/ui/Avatar';
import { BrandMark } from '@/components/BrandMark';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { NotificationBell } from '@/components/NotificationBell';
import { TellUs } from '@/components/TellUs';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { openCommandPalette } from '@/lib/search-open';
import { isDemoAccount } from '@/lib/demo';
import { findNav, navFor } from '@/lib/nav';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

export function Sidebar({ open = false, onClose }: { open?: boolean; onClose?: () => void }) {
  const { role, viewer, logout, user } = useAuth();
  const pathname = usePathname();
  const t = useTranslations('nav');
  const tc = useTranslations('common');
  const tx = useTx();
  const [account, setAccount] = useState(false);

  if (!role) return null;
  const active = findNav(viewer, pathname)?.section;

  return (
    <aside
      className={cn(
        'fixed inset-y-0 start-0 z-50 flex w-64 flex-col border-e border-hairline bg-surface transition-transform duration-300 lg:transform-none',
        !open && 'max-lg:-translate-x-full max-lg:rtl:translate-x-full',
      )}
    >
      <div className="flex items-start justify-between px-5 pb-4 pt-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-7 w-7 text-primary" />
            <span className="font-display text-xl font-semibold tracking-tight text-foreground">{tc('brand')}</span>
          </div>
          <p dir="auto" className="mt-2 truncate text-sm text-text-muted">{user?.agencyName || t('edition')}</p>
          {isDemoAccount(user?.email) && (
            <span className="mt-1.5 inline-flex rounded-md bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
              {t('demoData')}
            </span>
          )}
        </div>
        <NotificationBell className="-me-2 -mt-1.5 hidden lg:block" />
        <button
          onClick={onClose}
          aria-label={tc('closeMenu')}
          className="-me-2 -mt-1 flex h-11 w-11 items-center justify-center rounded-lg text-text-faint transition-colors hover:bg-surface-raised hover:text-foreground lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onClose?.();
            openCommandPalette();
          }}
          className="flex h-11 w-full items-center gap-3 rounded-xl border border-border bg-background px-3 text-sm text-text-muted transition-colors hover:border-primary/50 hover:text-foreground"
        >
          <Search className="h-4 w-4 shrink-0" />
          {tx('Search')}
        </button>
      </div>

      <nav aria-label={tx('Menu')} className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {navFor(viewer).map((section) => {
          const isActive = active?.label === section.label;
          return (
            <Link
              key={section.label}
              href={section.pages[0].href}
              onClick={onClose}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-text-muted hover:bg-surface-raised hover:text-foreground',
              )}
            >
              <section.icon className="h-5 w-5 shrink-0" strokeWidth={1.9} />
              <span dir="auto" className="truncate">{tx(section.label)}</span>
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-hairline p-3">
        {role !== 'ROOT_ADMIN' && (
          <Link
            href="/dashboard/help"
            onClick={onClose}
            aria-current={pathname === '/dashboard/help' ? 'page' : undefined}
            className={cn('flex h-10 items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium transition-colors', pathname === '/dashboard/help' ? 'bg-primary text-primary-foreground' : 'text-text-muted hover:bg-surface-raised hover:text-foreground')}
          >
            <CircleHelp className="h-5 w-5 shrink-0" strokeWidth={1.9} />
            {tx('Help')}
          </Link>
        )}
        {role !== 'ROOT_ADMIN' && <TellUs onOpen={onClose} />}
        <div className="flex items-center justify-between gap-2 px-1">
          <LocaleSwitcher className="min-w-0 text-sm" />
          <ThemeSwitch />
        </div>
        <div className="flex items-center gap-3 px-1">
          <button type="button" onClick={() => setAccount(true)} title={tx('My account')} className="-mx-1 flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1 py-1.5 text-start transition-colors hover:bg-surface-raised">
            <Avatar name={user?.name} size={36} />
            <span className="min-w-0 flex-1">
              <span dir="auto" className="block truncate text-sm font-medium text-foreground">{user?.name}</span>
              <span dir="auto" className="block truncate text-xs text-text-faint">{t(`roles.${role}`)}</span>
            </span>
          </button>
          <button
            onClick={logout}
            aria-label={tc('logout')}
            title={tc('logout')}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2.5 text-text-faint transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <LogOut className="h-5 w-5 rtl:rotate-180" />
          </button>
        </div>
      </div>
      <AccountModal isOpen={account} onClose={() => setAccount(false)} />
    </aside>
  );
}
