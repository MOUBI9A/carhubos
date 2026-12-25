/** Day (light) and Night (dark) look inside the app. Marketing pages stay dark. */
export type Theme = 'light' | 'dark';

export const THEME_COOKIE = 'carhub_theme';
export const DEFAULT_THEME: Theme = 'light';

const APP_PATHS = '(dashboard|admin|agent|portal|onboarding|verify-email|estimate-approval)';

/** Websites for visitors: the marketplace and the agencies. Always light, whatever the team member chose. */
const SITE_PATHS = '(cars|agency|sign|review)';

export function isAppPath(pathname: string): boolean {
  return new RegExp(`^/${APP_PATHS}(/|$)`).test(pathname);
}

export function isSitePath(pathname: string): boolean {
  return new RegExp(`^/${SITE_PATHS}(/|$)`).test(pathname);
}

export function readTheme(): Theme {
  const saved = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=(light|dark)`));
  return (saved?.[1] as Theme) ?? DEFAULT_THEME;
}

/** At its own address, every page belongs to the website of the agency. The server says so on <html>. */
export const isOwnAddress = () => typeof document !== 'undefined' && document.documentElement.dataset.site === '1';

export function applyTheme(pathname: string): Theme {
  const site = isOwnAddress() || isSitePath(pathname);
  const app = site || isAppPath(pathname);
  const theme = site ? 'light' : app ? readTheme() : 'dark';
  const html = document.documentElement;
  html.dataset.app = app ? '1' : '';
  html.dataset.theme = theme;
  html.classList.toggle('dark', theme === 'dark');
  return theme;
}

export function saveTheme(theme: Theme) {
  document.cookie = `${THEME_COOKIE}=${theme};path=/;max-age=${60 * 60 * 24 * 365};samesite=lax`;
}

/** Runs before the first paint, so a page never flashes in the wrong look. */
export const THEME_SCRIPT = `(function(){try{var p=location.pathname,s=document.documentElement.dataset.site==='1'||/^\\/${SITE_PATHS}(\\/|$)/.test(p),a=s||/^\\/${APP_PATHS}(\\/|$)/.test(p),m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)/),t=s?'light':a?(m?m[1]:'${DEFAULT_THEME}'):'dark',h=document.documentElement;h.dataset.app=a?'1':'';h.dataset.theme=t;h.classList.toggle('dark',t==='dark')}catch(e){}})()`;
