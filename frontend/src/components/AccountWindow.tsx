"use client";

import { lazyWindow } from '@/components/ui/lazy-window';

/** "My account" (password, code at login, devices), fetched when it is first opened. */
export const AccountModal = lazyWindow(() => import('./AccountModal').then((m) => m.AccountModal));
