import 'server-only';
import { headers } from 'next/headers';
import { doorOf } from '@/lib/hosts';

/** The address of this website, for links that leave it (search engines, WhatsApp previews). */
export async function origin(): Promise<string> {
  const fixed = process.env.PUBLIC_APP_URL?.replace(/\/$/, '');
  if (fixed) return fixed;
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3002';
  return `${host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https'}://${host}`;
}

/** At its own address the pages of an agency start at "/"; the front door (middleware.ts) says so. */
export async function siteBase(slug: string): Promise<string> {
  return (await headers()).get('x-agency-site') === '1' ? '' : `/agency/${slug}`;
}

/** The agency that lives at the address in the browser, for the files the front door does not touch. */
export async function agencyAtThisAddress(): Promise<{ slug: string; url: string } | null> {
  const h = await headers();
  const door = doorOf(h.get('x-forwarded-host') ?? h.get('host'));
  if (door.kind === 'main') return null;
  const slug = door.kind === 'name' ? door.slug : (await read<{ slug: string }>(`/public/hosts/${encodeURIComponent(door.host)}`).catch(() => null))?.slug;
  const site = slug ? await read<{ slug: string; url: string }>(`/public/sites/${encodeURIComponent(slug)}`).catch(() => null) : null;
  return site && { slug: site.slug, url: site.url };
}

/** Reads open data for a page before it is sent. `null` = it does not exist; an error = try again. */
export async function read<T>(path: string, query: Record<string, string | undefined> = {}): Promise<T | null> {
  const base = process.env.NEXT_PUBLIC_API_URL || `${await origin()}/api`;
  const params = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => !!e[1]));
  const res = await fetch(`${base}${path}${params.size ? `?${params}` : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return (await res.json()) as T;
}

/** Address values can come twice ("?city=a&city=b"); the first one counts. */
export const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.slice(0, 80);

/** When this page was written, for components/Fresh.tsx. */
export const madeNow = () => Date.now();
