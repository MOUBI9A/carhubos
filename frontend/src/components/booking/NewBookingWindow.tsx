"use client";

import { lazyWindow } from '@/components/ui/lazy-window';

/** The booking window, fetched when it is first needed (components/ui/lazy-window.tsx). */
export const NewBookingModal = lazyWindow(() => import('./NewBookingModal').then((m) => m.NewBookingModal));
