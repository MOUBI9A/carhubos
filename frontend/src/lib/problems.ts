import api from '@/lib/api';

/** Three from one visit are enough to know what is wrong. */
const MOST = 3;
const told = new Set<string>();

/** Things that are not a mistake of ours: old browsers, add-ons, a lost connection. */
const NOISE = /ResizeObserver|^Script error|AbortError|NetworkError|Network Error|Failed to fetch|Load failed|chrome-extension|moz-extension|timeout of \d+ms/i;

/** A page that was open while a new version went online asks for files that are gone. Loading it again is enough. */
export const isOldVersion = (error: unknown) => /ChunkLoadError|Loading (CSS )?chunk|dynamically imported module|Importing a module script failed/i.test(String((error as Error)?.name) + String((error as Error)?.message ?? error));

/** Tells the CarHub team that a page broke. Never the address after "?", never what was typed. */
export function tellProblem(error: unknown): void {
  if (typeof window === 'undefined') return;
  const e = error as (Error & { isAxiosError?: boolean; digest?: string }) | undefined;
  // The server already wrote down its own problems.
  if (!e || e.isAxiosError || isOldVersion(e)) return;
  const message = `${e.name ?? 'Error'}: ${e.message ?? String(e)}${e.digest ? ` (${e.digest})` : ''}`.slice(0, 500);
  if (NOISE.test(message) || told.has(message) || told.size >= MOST) return;
  told.add(message);
  api.post('/public/problems', { place: window.location.pathname.slice(0, 300), message }).catch(() => undefined);
}

let watching = false;
export function watchProblems(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  window.addEventListener('error', (event) => event.error && tellProblem(event.error));
  window.addEventListener('unhandledrejection', (event) => event.reason instanceof Error && tellProblem(event.reason));
}
