import api from '@/lib/api';

/** CarHub as an app on the phone: install it, and get alerts when it is closed. */

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let booted = false;
let install: InstallEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export const onInstallChange = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const canInstall = () => !!install;

/** Called one time, when the app opens: the browser offers the install only once, and early. */
export function bootPhoneApp() {
  if (booted) return;
  booted = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    install = e as InstallEvent;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    install = null;
    changed();
  });
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

export async function askInstall(): Promise<boolean> {
  if (!install) return false;
  await install.prompt();
  const { outcome } = await install.userChoice;
  install = null;
  changed();
  return outcome === 'accepted';
}

/** The CarHub app of the store shows this website and talks with it here (see mobile/src/bridge.ts). */
interface StoreApp {
  canLock: boolean;
  locked: boolean;
  lock: (on: boolean) => void;
}
export const storeApp = (): StoreApp | undefined => (typeof window === 'undefined' ? undefined : (window as { CarHubApp?: StoreApp }).CarHubApp);

/** The app said something new, for example that the lock is on. */
export const onStoreApp = (l: () => void) => {
  window.addEventListener('carhubapp', l);
  return () => window.removeEventListener('carhubapp', l);
};

export const isInstalled = () =>
  typeof window !== 'undefined' && (!!storeApp() || window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

export const isApple = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

export type AlertState = 'on' | 'off' | 'blocked' | 'install-first' | 'never';

const possible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;

export async function alertState(): Promise<AlertState> {
  // An iPhone gives alerts only to an app on the home screen.
  if (!possible()) return isApple() && !isInstalled() ? 'install-first' : 'never';
  if (Notification.permission === 'denied') return 'blocked';
  const worker = await navigator.serviceWorker.getRegistration();
  return Notification.permission === 'granted' && (await worker?.pushManager.getSubscription()) ? 'on' : 'off';
}

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const same = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

export async function turnOnAlerts(locale: string): Promise<AlertState> {
  // The question of the browser must come from a press, before anything slow.
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') return answer === 'denied' ? 'blocked' : 'off';
  await navigator.serviceWorker.register('/sw.js');
  const worker = await navigator.serviceWorker.ready;
  const key = bytes((await api.get<{ key: string }>('/push/key')).data.key);
  let subscription = await worker.pushManager.getSubscription();
  if (subscription && !same(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await api.post('/push/devices', { endpoint, ...keys, locale });
  return 'on';
}

/** Also at log out: the next person on this phone must not read the news of the first one. */
export async function turnOffAlerts(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
  if (!subscription) return;
  await api.delete('/push/devices', { data: { endpoint: subscription.endpoint } }).catch(() => undefined);
  await subscription.unsubscribe();
}
