"use client";

import { useLayoutEffect } from 'react';
import { usePathname } from 'next/navigation';
import { applyTheme } from '@/lib/theme';

/** Keeps the look right when moving between marketing pages and the app without a reload. */
export function ThemeSync() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    applyTheme(pathname);
  }, [pathname]);
  return null;
}
