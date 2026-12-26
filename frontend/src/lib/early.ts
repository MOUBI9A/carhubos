/**
 * Answers a page asked for while its code was still on the way.
 * The first script of an app page (app/layout.tsx) asks the server "who is it?" at once, and the first
 * page also asks for its numbers. When the code is ready the answers are often already there.
 */
type Shelf = Record<string, Promise<unknown> | undefined>;

/** The early answer called `name`, once. Later calls get nothing and ask the server as usual. */
export function takeEarly<T>(name: string): Promise<T> | undefined {
  if (typeof window === 'undefined') return undefined;
  const shelf = (window as { __CARHUB_EARLY?: Shelf }).__CARHUB_EARLY;
  const answer = shelf?.[name];
  if (shelf) delete shelf[name];
  return answer as Promise<T> | undefined;
}

/** The early answer, or the usual question when there is none or it failed (the usual one then says why). */
export async function earlyOr<T>(name: string, ask: () => Promise<T>): Promise<T> {
  const early = takeEarly<T>(name);
  if (early) {
    try {
      return await early;
    } catch {
      // Fall through: the usual question handles "not logged in" and the other answers.
    }
  }
  return ask();
}

/** Only pages of the app, where somebody logged in is expected. */
export const APP_PATH = /^\/(dashboard|agent|admin|portal)(\/|$)/;

export const earlyScript = (api: string) =>
  `(function(){try{var p=location.pathname;if(!${APP_PATH}.test(p))return;` +
  `var get=function(u){var a=fetch(${JSON.stringify(api)}+u,{credentials:'include',headers:{Accept:'application/json'}}).then(function(r){if(!r.ok)throw r.status;return r.json()});a.catch(function(){});return a};` +
  `var e=window.__CARHUB_EARLY={me:get('/auth/me')};if(p==='/dashboard')e.home=get('/analytics/command-centre')}catch(_){}})()`;

/**
 * Who was here last time, kept by this browser (lib/contexts/AuthContext.tsx). A person who comes back
 * sees the app at once, while the server is asked again who it is. It only decides what is drawn:
 * the server still checks every request.
 */
const KEPT = 'carhub:me';
export function keptPerson<T extends { role?: unknown }>(): T | null {
  try {
    const note = window.localStorage.getItem(KEPT);
    const person = note ? (JSON.parse(note) as T) : null;
    return person && typeof person.role === 'string' ? person : null;
  } catch {
    return null;
  }
}
export function keepPerson(person: object | null) {
  try {
    if (person) window.localStorage.setItem(KEPT, JSON.stringify(person));
    else window.localStorage.removeItem(KEPT);
  } catch {
    // Private windows may refuse: the app then waits for the server, as before.
  }
}
/** Addresses of the server that change who is logged in: after them the note is not true any more. */
export const CHANGES_PERSON = /\/auth\/(login|login\/code|logout|demo|exit-impersonation)$|\/impersonate$/;
