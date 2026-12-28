/** Demo and example addresses do not exist; writing to them only hurts our domain. */
export function isRealAddress(email: string | null | undefined): email is string {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  const host = email.split('@')[1].toLowerCase();
  return !/(^|\.)(carhub\.os|example\.(com|net|org)|test|invalid|localhost|local)$/.test(host);
}
