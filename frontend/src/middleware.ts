import { NextRequest, NextResponse } from 'next/server';
import {
  defaultLocale,
  isLocale,
  LOCALE_COOKIE,
  negotiateLocale,
  type Locale,
} from './i18n/config';
import { doorOf, isHousePage, mainSite, type Door } from './lib/hosts';
import { copyAddress, hasReadyCopy, isPageOpening, withoutMarks } from './lib/ready-pages';

type Home = { slug: string; host: string | null; useOwn: boolean; address: string };
const known = new Map<string, { at: number; home: Home | null }>();

/** Which agency lives at this own domain? The answer is kept for a minute. */
async function whoLives(host: string, request: NextRequest): Promise<Home | null> {
  const kept = known.get(host);
  if (kept && Date.now() - kept.at < 60_000) return kept.home;
  const api = process.env.NEXT_PUBLIC_API_URL || (process.env.PUBLIC_APP_URL ? `${process.env.PUBLIC_APP_URL.replace(/\/$/, '')}/api` : `${request.nextUrl.origin}/api`);
  try {
    const res = await fetch(`${api}/public/hosts/${encodeURIComponent(host)}`, { signal: AbortSignal.timeout(5_000) });
    if (!res.ok && res.status !== 404) return kept?.home ?? null;
    const home = res.ok ? ((await res.json()) as Home) : null;
    if (known.size > 1000) known.clear();
    known.set(host, { at: Date.now(), home });
    return home;
  } catch {
    return kept?.home ?? null; // The answer of a minute ago is better than none.
  }
}

/** At the door of an agency only its website exists; everything else is at carhub.codes. */
async function agencySite(request: NextRequest, door: Exclude<Door, { kind: 'main' }>, locale: Locale) {
  const { pathname, search } = request.nextUrl;
  let slug = '';
  if (door.kind === 'name') slug = door.slug;
  else {
    const home = await whoLives(door.host, request);
    if (!home) return NextResponse.redirect(mainSite('/cars'), 307);
    // The plan no longer has an own domain: the free address of the agency still works.
    if (!home.useOwn) return NextResponse.redirect(`${home.address}${pathname}${search}`, 307);
    slug = home.slug;
  }
  if (isHousePage(pathname)) return NextResponse.redirect(mainSite(`${pathname}${search}`), 307);
  // "/agency/atlas/…" copied from the old address.
  const old = pathname.match(/^\/agency\/[^/]+(\/.*)?$/);
  if (old) {
    const url = request.nextUrl.clone();
    return NextResponse.redirect(`${url.protocol}//${request.headers.get('host')}${old[1] ?? '/'}${search}`, 307);
  }
  const opening = isPageOpening(request.headers.get('accept'));
  const clean = opening && withoutMarks(request.nextUrl);
  if (clean) return NextResponse.redirect(`${clean.protocol}//${request.headers.get('host')}${clean.pathname}${clean.search}`, 307);
  const url = request.nextUrl.clone();
  url.pathname = `/agency/${slug}${pathname === '/' ? '' : pathname}`;
  const headers = new Headers(request.headers);
  headers.set('x-agency-site', '1');
  return NextResponse.rewrite(opening ? copyAddress(url, locale) : url, { request: { headers } });
}

/**
 * Next.js 16 also calls this file "proxy", but a proxy runs in a normal server that sleeps when nobody
 * comes: the first visitor then waits most of a second more. As "middleware" it runs at the edge of the
 * network, which does not sleep. Rename it when Next.js offers the edge for "proxy" too.
 */
export async function middleware(request: NextRequest) {
  const door = doorOf(request.headers.get('x-forwarded-host') ?? request.headers.get('host'));
  const known = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(known) ? known : negotiateLocale(request.headers.get('accept-language')) || defaultLocale;
  if (door.kind !== 'main') return withLanguage(request, await agencySite(request, door, locale), locale);

  // Logged-out visitors do not need to boot the client AuthProvider and wait for
  // /auth/me just to discover that the public landing page is their destination.
  // Keep the existing client-side role redirect for authenticated users.
  if (request.nextUrl.pathname === '/' && !request.cookies.has('infinity_token')) {
    const landingUrl = request.nextUrl.clone();
    // The app on the phone opens on the login, not on the presentation of CarHub.
    landingUrl.pathname = landingUrl.searchParams.has('app') ? '/login' : '/landing';
    landingUrl.search = '';
    return NextResponse.redirect(landingUrl);
  }

  if (isPageOpening(request.headers.get('accept')) && hasReadyCopy(request.nextUrl.pathname)) {
    const clean = withoutMarks(request.nextUrl);
    if (clean) return withLanguage(request, NextResponse.redirect(clean, 307), locale);
    return withLanguage(request, NextResponse.rewrite(copyAddress(request.nextUrl, locale)), locale);
  }
  return withLanguage(request, NextResponse.next(), locale);
}

/** The first visit chooses the language of the browser and remembers it. */
function withLanguage(request: NextRequest, response: NextResponse, locale: Locale) {
  if (isLocale(request.cookies.get(LOCALE_COOKIE)?.value)) return response;
  response.cookies.set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
