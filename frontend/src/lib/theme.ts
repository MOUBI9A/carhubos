/** Day (light) and Night (dark) look inside the app. Every page for visitors is light: one look everywhere. */
export type Theme = 'light' | 'dark';

export const THEME_COOKIE = 'carhub_theme';
export const DEFAULT_THEME: Theme = 'light';

const APP_PATHS = '(dashboard|admin|agent|portal|onboarding|verify-email|estimate-approval)';

/**
 * Pages for visitors: the marketplace, the agencies, and our own first page, login, sign-up and rules.
 * Always light, whatever the team member chose. Every page that is not inside the app is one of them.
 */

export function isAppPath(pathname: string): boolean {
  return new RegExp(`^/${APP_PATHS}(/|$)`).test(pathname);
}

export function isSitePath(pathname: string): boolean {
  return !isAppPath(pathname);
}

export function readTheme(): Theme {
  const saved = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=(light|dark)`));
  return (saved?.[1] as Theme) ?? DEFAULT_THEME;
}

/** At its own address, every page belongs to the website of the agency. The server says so on <html>. */
export const isOwnAddress = () => typeof document !== 'undefined' && document.documentElement.dataset.site === '1';

export function applyTheme(pathname: string): Theme {
  const site = isOwnAddress() || isSitePath(pathname);
  const theme = site ? 'light' : readTheme();
  const html = document.documentElement;
  html.dataset.app = '1';
  html.dataset.theme = theme;
  html.classList.toggle('dark', theme === 'dark');
  return theme;
}

export function saveTheme(theme: Theme) {
  document.cookie = `${THEME_COOKIE}=${theme};path=/;max-age=${60 * 60 * 24 * 365};samesite=lax`;
}

/** Runs before the first paint, so a page never flashes in the wrong look. */
export const THEME_SCRIPT = `(function(){try{var p=location.pathname,s=document.documentElement.dataset.site==='1'||!/^\\/${APP_PATHS}(\\/|$)/.test(p),m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)/),t=s?'light':(m?m[1]:'${DEFAULT_THEME}'),h=document.documentElement;h.dataset.app='1';h.dataset.theme=t;h.classList.toggle('dark',t==='dark')}catch(e){}})()`;
