/** Accounts of the built-in demo company. Their numbers are samples, so we say so. */
export const isDemoAccount = (email?: string | null) => /@(carhub\.os|demo\.carhub\.codes)$/i.test(email ?? '');

/** The accounts a visitor can choose, and the first page of each. */
export const DEMO_HOME = { OWNER: '/dashboard', AGENT: '/agent', RENTER: '/portal' } as const;
export type DemoRole = keyof typeof DEMO_HOME;

/**
 * The public demo ("Try the demo"): anybody can look at everything, and the server saves nothing.
 * When a button wants to save, one window explains it (components/Demo) instead of an error.
 */
export const DEMO_STOP = 'carhub:demo-stop';
export type DemoStop = 'save' | 'call';

let inside = false;
export const setInDemo = (on: boolean) => {
  inside = on;
};
export const inDemo = () => inside;

/** What the site sends by itself, without a press of the visitor. */
const BY_ITSELF = /^\/(locks|notifications|push|public)\b/;

let last = 0;
export function demoStop(why: DemoStop, url = ''): void {
  if (BY_ITSELF.test(url)) return;
  last = Date.now();
  window.dispatchEvent(new CustomEvent<DemoStop>(DEMO_STOP, { detail: why }));
}
/** The window explains it already: no second red message about the internet. */
export const justExplained = () => Date.now() - last < 2000;
