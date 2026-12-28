"use client";

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

const NEW_ENOUGH = 20_000;

/**
 * The page opens at once from a ready copy (lib/ready-pages.ts). When that copy is not new, the
 * newest cars and prices are asked for and take their place, without a word and without a jump.
 */
export function Fresh({ madeAt }: { madeAt: number }) {
  const router = useRouter();
  const asked = useRef(false);
  useEffect(() => {
    // Also when the clock of the phone is wrong: one question too many costs nothing.
    if (asked.current || Math.abs(Date.now() - madeAt) < NEW_ENOUGH) return;
    asked.current = true;
    router.refresh();
  }, [madeAt, router]);
  return null;
}
