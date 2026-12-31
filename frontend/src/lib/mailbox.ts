export interface Mailbox {
  name: 'Gmail' | 'Outlook' | 'Yahoo';
  url: string;
}

/**
 * Where the person reads this address. Gmail opens on our email itself, also when it
 * is in spam; the others open their page. Null for a mailbox we do not know.
 */
export function mailboxFor(email: string | null | undefined): Mailbox | null {
  const address = (email ?? '').trim().toLowerCase();
  const host = address.split('@')[1] ?? '';
  if (/^(gmail|googlemail)\.com$/.test(host)) {
    // Somebody with two Google accounts lands in the right one.
    return { name: 'Gmail', url: `https://mail.google.com/mail/?authuser=${encodeURIComponent(address)}#search/${encodeURIComponent('in:anywhere from:carhub.codes')}` };
  }
  if (/^(outlook|hotmail|live|msn)\.[a-z.]{2,6}$/.test(host)) return { name: 'Outlook', url: 'https://outlook.live.com/mail/' };
  if (/^(yahoo\.[a-z.]{2,6}|ymail\.com)$/.test(host)) return { name: 'Yahoo', url: 'https://mail.yahoo.com/' };
  return null;
}
