"use client";

import { useAuth } from '@/lib/contexts/AuthContext';

/** Shows its content only to people who have the right to use it, so nobody meets a button that says no. */
export function Can({ right, children }: { right: string; children: React.ReactNode }) {
  const { can } = useAuth();
  return can(right) ? <>{children}</> : null;
}
