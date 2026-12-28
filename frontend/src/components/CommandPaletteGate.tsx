"use client";

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { OPEN_EVENT } from '@/lib/search-open';

const CommandPalette = dynamic(() => import('./CommandPalette').then((m) => m.CommandPalette), { ssr: false });

/**
 * The search box is on every page, but most visits never open it. Its code (with the whole help index)
 * comes the first time somebody asks for it, and it opens as soon as it is there.
 */
export function CommandPaletteGate() {
  const [wanted, setWanted] = useState(false);

  useEffect(() => {
    if (wanted) return;
    const want = () => setWanted(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key?.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        want();
      }
    };
    window.addEventListener(OPEN_EVENT, want);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, want);
      document.removeEventListener('keydown', onKey);
    };
  }, [wanted]);

  return wanted ? <CommandPalette startOpen /> : null;
}
