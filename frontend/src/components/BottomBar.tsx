"use client";

import { IntentLink as Link } from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Menu } from 'lucide-react';
import { useAuth } from '@/lib/contexts/AuthContext';
import { findNav, navFor } from '@/lib/nav';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

/** Phones: the four most used places and the full menu, where the thumb is. */
export function BottomBar({ onMenu }: { onMenu: () => void }) {
  const { role, viewer } = useAuth();
  const pathname = usePathname();
  const tx = useTx();
  const tc = useTranslations('common');
  if (!role) return null;

  const active = findNav(viewer, pathname)?.section;
  const sections = navFor(viewer).slice(0, 4);
  const cell = 'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[0.75rem] font-medium tracking-tight';

  return (
    <nav
      aria-label={tx('Main pages')}
      className="fixed inset-x-0 bottom-0 z-30 flex h-16 border-t border-hairline bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {sections.map((s) => (
        <Link
          key={s.label}
          href={s.pages[0].href}
          aria-current={active?.label === s.label ? 'page' : undefined}
          className={cn(cell, active?.label === s.label ? 'text-primary' : 'text-text-muted')}
        >
          <s.icon className="h-6 w-6" strokeWidth={active?.label === s.label ? 2.2 : 1.8} />
          <span dir="auto" className="max-w-full truncate">{tx(s.label)}</span>
        </Link>
      ))}
      <button
        type="button"
        onClick={onMenu}
        aria-label={tc('openMenu')}
        className={cn(cell, active && !sections.some((s) => s.label === active.label) ? 'text-primary' : 'text-text-muted')}
      >
        <Menu className="h-6 w-6" strokeWidth={1.8} />
        <span>{tx('Menu')}</span>
      </button>
    </nav>
  );
}
