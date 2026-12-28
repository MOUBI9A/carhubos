"use client";

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Moon, Sun } from 'lucide-react';
import { applyTheme, readTheme, saveTheme, type Theme } from '@/lib/theme';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

/** Day / Night. The choice is kept on this device. */
export function ThemeSwitch({ className }: { className?: string }) {
  const tx = useTx();
  const pathname = usePathname();
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => setTheme(readTheme()), []);

  const choose = (next: Theme) => {
    saveTheme(next);
    setTheme(next);
    applyTheme(pathname);
  };

  return (
    <div
      role="group"
      aria-label={tx('Look')}
      className={cn('inline-flex rounded-lg border border-hairline bg-surface-raised p-0.5', className)}
    >
      {([
        { id: 'light', label: 'Day look', icon: Sun },
        { id: 'dark', label: 'Night look', icon: Moon },
      ] as const).map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={theme === id}
          aria-label={tx(label)}
          title={tx(label)}
          onClick={() => choose(id)}
          className={cn(
            'flex h-11 w-11 items-center justify-center rounded-md transition-colors',
            theme === id ? 'bg-surface text-primary shadow-sm' : 'text-text-faint hover:text-foreground',
          )}
        >
          <Icon className="h-5 w-5" />
        </button>
      ))}
    </div>
  );
}
