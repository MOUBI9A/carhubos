"use client";

import { useSyncExternalStore } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import { onStoreApp, storeApp } from '@/lib/phone-app';

const state = () => {
  const app = storeApp();
  return app?.canLock ? (app.locked ? 'on' : 'off') : null;
};

/** Only in the CarHub app of the store, on a phone that has a face, a fingerprint or a code. */
export function AppLock() {
  const tx = useTx();
  const lock = useSyncExternalStore(onStoreApp, state, () => null);
  if (!lock) return null;
  return (
    <section className="rounded-2xl border border-hairline p-5">
      <h3 className="flex items-center gap-2.5 text-base font-semibold text-foreground"><Lock className="h-5 w-5 shrink-0 text-primary" />{tx(lock === 'on' ? 'The app is locked' : 'Lock the app')}</h3>
      <p className="mt-1.5 text-sm text-text-muted">{tx('CarHub asks for your face, your fingerprint or the code of the phone when it opens.')}</p>
      <Button variant={lock === 'on' ? 'ghost' : 'primary'} className="mt-4 w-full" onClick={() => storeApp()?.lock(lock === 'off')}>{tx(lock === 'on' ? 'Turn off' : 'Turn on')}</Button>
    </section>
  );
}
