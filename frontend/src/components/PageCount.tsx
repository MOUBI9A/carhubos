"use client";

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import api from '@/lib/api';

const SEEN = 'carhub_opened';

/**
 * Tells the server which kind of page was opened, one time for each page in a visit.
 * Only the path leaves, without what comes after "?"; the server cuts every number out of it and adds one to a count
 * (backend/src/feedback). No name, no agency, no device.
 */
export function PageCount() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || /^\/(sign|review|estimate-approval)\//.test(pathname)) return;
    const kind = pathname.split('/').slice(0, 4).map((p) => (/\d/.test(p) ? '…' : p)).join('/');
    try {
      const seen: string[] = JSON.parse(sessionStorage.getItem(SEEN) ?? '[]');
      if (seen.includes(kind)) return;
      sessionStorage.setItem(SEEN, JSON.stringify([...seen, kind].slice(-80)));
    } catch {
      // Private mode: count it anyway, it is only a number.
    }
    // At its own address the website of an agency has no "/agency/…" in the path: say what it is.
    const site = document.documentElement.dataset.site === '1';
    const page = site ? (pathname === '/' ? '/agency/site' : '/agency/site/car') : pathname;
    void api.post('/public/opened', { page }).catch(() => undefined);
  }, [pathname]);
  return null;
}
