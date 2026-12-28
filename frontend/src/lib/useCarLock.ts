"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import api from '@/lib/api';
import { inDemo } from '@/lib/demo';

/** `car`: the page of a car. `booking`: a car chosen in a new booking. */
export type LockKind = 'car' | 'booking';

const RENEW_MS = 25_000;
const LOOK_MS = 6_000;
/** Somebody who leaves the page open and goes for lunch must not block the car. */
const IDLE_MS = 3 * 60_000;

interface LockAnswer {
  mine: boolean;
  by: string | null;
}

/**
 * Keeps a car for the person who works on it. `by` is the name of the colleague
 * who has it now, or null. When the colleague leaves, the car is taken by itself
 * and `onFree` runs.
 */
export function useCarLock(
  kind: LockKind,
  carId: string | null | undefined,
  { canTake = true, onFree }: { canTake?: boolean; onFree?: () => void } = {},
): { by: string | null; checked: boolean } {
  const [state, setState] = useState<{ by: string | null; checked: boolean }>({ by: null, checked: false });
  const free = useRef(onFree);
  useEffect(() => {
    free.current = onFree;
  }, [onFree]);

  const release = useCallback(
    (id: string) => {
      // A beacon still leaves when the tab is closing; a normal request would be cut.
      navigator.sendBeacon?.(`${api.defaults.baseURL ?? '/api'}/locks/${kind}/${id}/release`);
    },
    [kind],
  );

  useEffect(() => {
    if (!carId || inDemo()) {
      // In the demo nobody works on the cars: they are always free.
      setState({ by: null, checked: !!carId });
      return;
    }
    let live = true;
    let mine = false;
    let blockedBy: string | null = null;
    let lastMove = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const moved = () => {
      const wasIdle = Date.now() - lastMove > IDLE_MS;
      lastMove = Date.now();
      if (wasIdle && !mine) void tick();
    };

    const tick = async () => {
      if (timer) clearTimeout(timer);
      const away = document.hidden || Date.now() - lastMove > IDLE_MS;
      if (away && canTake) {
        if (mine) {
          mine = false;
          release(carId);
        }
      } else {
        try {
          const { data } = canTake
            ? await api.post<LockAnswer>(`/locks/${kind}/${carId}`)
            : await api.get<LockAnswer>(`/locks/${kind}/${carId}`);
          if (!live) {
            if (data.mine) release(carId);
            return;
          }
          mine = data.mine;
          const becameFree = !!blockedBy && !data.by;
          blockedBy = data.by;
          setState({ by: data.by, checked: true });
          if (becameFree) free.current?.();
        } catch {
          // The lock is a help between colleagues. The server still refuses a double change.
        }
      }
      if (live) timer = setTimeout(tick, mine ? RENEW_MS : LOOK_MS);
    };

    void tick();
    const back = () => {
      lastMove = Date.now();
      void tick();
    };
    const leave = () => mine && release(carId);
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    events.forEach((e) => window.addEventListener(e, moved, { passive: true }));
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pagehide', leave);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, moved));
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('pagehide', leave);
      if (mine) release(carId);
    };
  }, [carId, kind, canTake, release]);

  return state;
}
