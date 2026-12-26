"use client";

import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';

/**
 * A window whose code comes when it is needed, not with the page that holds its button.
 * The page starts lighter; a few seconds after it is drawn the code is fetched quietly, so the
 * first press still opens at once.
 *
 *   const NewBookingModal = lazyWindow(() => import('./NewBookingModal').then((m) => m.NewBookingModal));
 */
export function lazyWindow<P extends { isOpen: boolean }>(load: () => Promise<ComponentType<P>>) {
  let coming: Promise<{ default: ComponentType<P> }> | undefined;
  const bring = () => (coming ??= load().then((window) => ({ default: window })));
  const Loaded = lazy(bring);

  return function LazyWindow(props: P) {
    const [wanted, setWanted] = useState(false);
    if (props.isOpen && !wanted) setWanted(true);

    useEffect(() => {
      const wait = window.setTimeout(() => void bring().catch(() => { coming = undefined; }), 4000);
      return () => window.clearTimeout(wait);
    }, []);

    if (!wanted) return null;
    return (
      <Suspense fallback={null}>
        <Loaded {...(props as any)} />
      </Suspense>
    );
  };
}
