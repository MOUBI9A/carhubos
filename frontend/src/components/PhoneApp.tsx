"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { useLocale } from 'next-intl';
import { BellRing, Check, Download, Share, SquarePlus, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { inDemo } from '@/lib/demo';
import { useToast } from '@/lib/contexts/ToastContext';
import { alertState, askInstall, bootPhoneApp, canInstall, isApple, isInstalled, onInstallChange, storeApp, turnOffAlerts, turnOnAlerts, type AlertState } from '@/lib/phone-app';

const LATER = 'carhub_app_later';
const never = () => () => undefined;

/** Starts the phone part of CarHub. It draws nothing. */
export function PhoneAppBoot() {
  useEffect(() => bootPhoneApp(), []);
  return null;
}

/** Two choices: CarHub as an app, and alerts when it is closed. */
export function PhoneAppModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const tx = useTx();
  const locale = useLocale();
  const { showToast } = useToast();
  const offered = useSyncExternalStore(onInstallChange, canInstall, () => false);
  const [installed, setInstalled] = useState(false);
  const [apple, setApple] = useState(false);
  const [alerts, setAlerts] = useState<AlertState | null>(null);
  const [busy, setBusy] = useState(false);
  const [brave, setBrave] = useState(false);

  const look = useCallback(() => {
    setInstalled(isInstalled());
    setApple(isApple());
    alertState().then(setAlerts, () => setAlerts('never'));
  }, []);
  useEffect(() => {
    if (isOpen) look();
  }, [isOpen, look]);

  const on = async () => {
    setBusy(true);
    setBrave(false);
    try {
      const state = await turnOnAlerts(locale);
      setAlerts(state);
      if (state === 'on') {
        showToast('success', tx('Alerts are on'), tx('A first alert comes now.'));
        api.post('/push/test').catch(() => undefined);
      }
    } catch {
      setBrave('brave' in navigator);
      showToast('danger', tx('Alerts are not on'), tx('This browser refused. Try with another browser.'));
    } finally {
      setBusy(false);
    }
  };
  const off = async () => {
    setBusy(true);
    try {
      await turnOffAlerts();
      look();
    } finally {
      setBusy(false);
    }
  };

  const text: Record<AlertState, string> = {
    on: 'You get an alert for a new request, a signed contract, more days and a service. And each morning: the cars that leave, come back or are late.',
    off: 'A new request, a signed contract, more days, a service: your phone tells you, also when CarHub is closed. And each morning: the cars that leave, come back or are late.',
    blocked: 'Alerts are blocked for this website. Open the settings of your browser, choose carhub.codes, and allow notifications.',
    'install-first': 'On an iPhone, put CarHub on the home screen first. Then open it from there and come back here.',
    never: 'This browser cannot show alerts. Try with Chrome, Edge, Firefox or Safari.',
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={tx('CarHub on your phone')} description={tx('Free. Nothing to download from a store.')}>
      <div className="space-y-4">
        <section className="rounded-2xl border border-hairline p-5">
          <h3 className="flex items-center gap-2.5 text-base font-semibold text-foreground"><Download className="h-5 w-5 shrink-0 text-primary" />{tx('Put the app on the home screen')}</h3>
          {installed ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-foreground"><Check className="h-5 w-5 text-success" />{tx('Done. You are in the app.')}</p>
          ) : offered ? (
            <>
              <p className="mt-1.5 text-sm text-text-muted">{tx('CarHub opens with one press, on the whole screen.')}</p>
              <Button className="mt-4 w-full" onClick={() => askInstall().then((yes) => yes && showToast('success', tx('The app is on your home screen'), ''))}>{tx('Install the app')}</Button>
            </>
          ) : (
            <ol className="mt-3 space-y-2.5 text-sm text-foreground">
              {(apple
                ? ([[Share, 'Press Share at the bottom of Safari'], [SquarePlus, 'Choose “Add to Home Screen”'], [Check, 'Press Add']] as const)
                : ([[Share, 'Open the menu of the browser (three dots or lines)'], [SquarePlus, 'Choose “Install app” or “Add to home screen”'], [Check, 'Press Install']] as const)
              ).map(([Icon, line]) => <li key={line} className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-raised"><Icon className="h-4 w-4" /></span>{tx(line)}</li>)}
            </ol>
          )}
        </section>
        {/* The app of the store has its own alerts later; the ones of the browser do not work in it. */}
        {!(alerts === 'never' && storeApp()) && <section className="rounded-2xl border border-hairline p-5">
          <h3 className="flex items-center gap-2.5 text-base font-semibold text-foreground"><BellRing className="h-5 w-5 shrink-0 text-primary" />{tx(alerts === 'on' ? 'Alerts are on' : 'Alerts on this device')}</h3>
          <p className="mt-1.5 text-sm text-text-muted">{alerts ? tx(text[alerts]) : '…'}</p>
          {brave && <p className="mt-2 rounded-xl bg-warning/10 px-4 py-3 text-sm text-foreground">{tx('In Brave: open Settings, then “Privacy and security”, and turn on “Use Google services for push messaging”. Then try again.')}</p>}
          {alerts === 'off' && <Button className="mt-4 w-full" onClick={on} isLoading={busy}>{tx('Turn on the alerts')}</Button>}
          {alerts === 'on' && (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => api.post('/push/test').catch(() => undefined)}>{tx('Send a test')}</Button>
              <Button variant="ghost" onClick={off} isLoading={busy}>{tx('Turn off')}</Button>
            </div>
          )}
        </section>}
      </div>
    </Modal>
  );
}

/** On the home page, on a phone, until the app is there or the person says "later". */
export function PhoneAppCard() {
  const tx = useTx();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);
  // Known only in the browser; the server draws nothing.
  const useful = useSyncExternalStore(never, () => {
    try {
      return !isInstalled() && window.matchMedia('(max-width: 1023px)').matches && !localStorage.getItem(LATER);
    } catch {
      return false;
    }
  }, () => false);
  if (!useful || gone || inDemo() || !['/dashboard', '/agent'].includes(pathname)) return null;

  const later = () => {
    try {
      localStorage.setItem(LATER, '1');
    } catch {
      // It comes back at the next visit.
    }
    setGone(true);
  };
  return (
    <div className="mb-6 flex items-center gap-3 rounded-2xl border border-hairline bg-surface p-3 ps-4">
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-start">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/app/icon-192.png" alt="" width={40} height={40} className="shrink-0 rounded-[10px]" />
        <span className="min-w-0"><span className="block font-semibold text-foreground">{tx('Put CarHub on your phone')}</span><span className="block text-sm text-text-muted">{tx('The app and its alerts. Free.')}</span></span>
      </button>
      <button type="button" onClick={later} aria-label={tx('Later')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-text-muted hover:bg-surface-raised"><X className="h-5 w-5" /></button>
      <PhoneAppModal isOpen={open} onClose={() => setOpen(false)} />
    </div>
  );
}
