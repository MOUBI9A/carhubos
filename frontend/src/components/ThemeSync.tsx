"use client";

import { useEffect, useLayoutEffect } from 'react';
import { usePathname } from 'next/navigation';
import { watchProblems } from '@/lib/problems';
import { applyTheme } from '@/lib/theme';

/** On every page: keeps the look right without a reload, and tells the CarHub team when a page breaks. */
export function ThemeSync() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    applyTheme(pathname);
  }, [pathname]);
  useEffect(() => watchProblems(), []);
  return null;
}
