/** "https://WWW.Atlas-Rent.ma/cars" → "atlas-rent.ma". Null when it is not a domain name. */
export function cleanDomain(typed: string): string | null {
  const host = typed
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.$/, '')
    .replace(/^www\./, '');
  if (host.length > 200) return null;
  // Letters, digits and dashes, at least two parts, and an ending that is not a number (so no IP address).
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/.test(host) ? host : null;
}

/** Endings with two parts, where three parts are still "the name itself". */
const TWO_PARTS = /\.(?:(?:co|net|org|gov|ac|press)\.ma|(?:co|org|me|ltd|plc|ac|gov)\.uk|com\.(?:au|br|mx|tr|sg|cn|eg|sa|tn|ly)|co\.(?:nz|za|jp|in|kr|id|il)|asso\.fr|com\.fr|gouv\.fr)$/;

/** "atlas-rent.ma" is the name itself: people also type www. "location.atlas.ma" stands alone. */
export const isApex = (domain: string) => domain.split('.').length === (TWO_PARTS.test(domain) ? 3 : 2);

/** The part to write in the "name" field at the seller of the domain. */
export function hostPart(name: string, domain: string): string {
  const parts = domain.split('.');
  const base = isApex(domain) ? domain : parts.slice(TWO_PARTS.test(domain) ? -3 : -2).join('.');
  return name === base ? '@' : name.slice(0, -(base.length + 1));
}

/** The domain of CarHub itself: "carhub.codes" (or "localhost" on a developer's computer). */
export function rootHost(site = process.env.PUBLIC_APP_URL || 'http://localhost:3002'): { host: string; port: string; protocol: string } {
  const url = new URL(site);
  return { host: url.hostname.replace(/^www\./, ''), port: url.port ? `:${url.port}` : '', protocol: url.protocol };
}
