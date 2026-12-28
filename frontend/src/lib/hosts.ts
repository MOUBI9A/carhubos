/** carhub.codes is the house; <name>.carhub.codes and www.their-name.ma are doors to one agency. */
export const ROOT_HOST = process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'carhub.codes';

export type Door = { kind: 'main' } | { kind: 'name'; slug: string } | { kind: 'own'; host: string };

/** Which door did the visitor use? */
export function doorOf(typed: string | null | undefined): Door {
  const host = (typed ?? '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!host || host === ROOT_HOST || host === `www.${ROOT_HOST}`) return { kind: 'main' };
  if (host.endsWith(`.${ROOT_HOST}`)) return { kind: 'name', slug: host.slice(0, -(ROOT_HOST.length + 1)) };
  // Previews of the hosting, a developer's computer, an address made of numbers.
  if (host.endsWith('.vercel.app') || host === 'localhost' || host.endsWith('.localhost') || /^[\d.]+$/.test(host) || host.includes('[')) return { kind: 'main' };
  return { kind: 'own', host };
}

/** A page of CarHub itself, also when it is asked for at the door of an agency. */
export const mainSite = (path = '') => (ROOT_HOST === 'localhost' ? `http://localhost:3002${path}` : `https://www.${ROOT_HOST}${path}`);

/** Pages of CarHub that an agency website does not have. */
const HOUSE = new Set(['login', 'signup', 'demo', 'dashboard', 'admin', 'agent', 'portal', 'cars', 'landing', 'sign', 'review', 'my', 'offers', 'onboarding', 'verify-email', 'forgot-password', 'reset-password', 'privacy', 'terms', 'support', 'account-deletion', 'estimate-approval']);
export const isHousePage = (pathname: string) => HOUSE.has(pathname.split('/')[1] ?? '');
