"use client";

import { useEffect, useRef } from 'react';
import { IntentLink as Link } from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/contexts/AuthContext';
import { findNav } from '@/lib/nav';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

/** The pages of the current menu section, side by side. Hidden when the section has only one page. */
export function SectionTabs() {
  const { viewer } = useAuth();
  const pathname = usePathname();
  const tx = useTx();
  const activeRef = useRef<HTMLAnchorElement>(null);
  const current = findNav(viewer, pathname);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname]);

  if (!current || current.section.pages.length < 2) return null;

  return (
    <nav
      aria-label={tx(current.section.label)}
      className="-mx-4 mb-4 overflow-x-auto border-b border-hairline px-4 [scrollbar-width:none] sm:mb-6 lg:-mx-8 lg:mb-8 lg:px-8 [&::-webkit-scrollbar]:hidden"
    >
      <div className="flex w-max gap-1">
        {current.section.pages.map((p) => {
          const isActive = p.href === current.page.href;
          return (
            <Link
              key={p.href}
              ref={isActive ? activeRef : undefined}
              href={p.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex h-12 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors sm:px-4',
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-text-muted hover:border-border hover:text-foreground',
              )}
            >
              <p.icon className="h-4 w-4" />
              {tx(p.label)}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
