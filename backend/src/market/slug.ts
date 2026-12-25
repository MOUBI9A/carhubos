/** The name becomes <name>.carhub.codes: nothing that sounds like CarHub itself, or that the domain already uses. */
const TAKEN = new Set(
  (
    'admin agency agent agencies api app apps account accounts assets auth autoconfig autodiscover bank beta billing blog carhub cars cdn contact dashboard demo dev dns docs email ' +
    'files ftp guide help host hub imap img info invoice invoices landing legal live login mail manage mobile mx my new news noreply ns ns1 ns2 order orders owner pay payment payments ' +
    'plan plans pop portal pricing privacy resend root rsend secure security send shop sign signin signup smtp staging static status store support team terms test ' +
    'verify vercel web webmail website www www1 www2'
  ).split(' '),
);

/** "Atlas Rent, Fès" becomes "atlas-rent-fes". Empty when nothing can be written in Latin letters. */
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

/** The same rule the CarHub team follows when it adds an agency by hand. */
export const SLUG_RULE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

/**
 * A free web name for this agency. `isFree` asks the database.
 * A name in Arabic letters has no Latin form, so it falls back to "agency-1234".
 */
export async function freeSlug(
  name: string,
  isFree: (slug: string) => Promise<boolean>,
  random: () => string = () => Math.random().toString(36).slice(2, 6),
): Promise<string> {
  const base = slugify(name);
  const usable = base.length >= 3 && !TAKEN.has(base);
  if (usable && (await isFree(base))) return base;
  const start = (base || 'agency').slice(0, 34);
  for (let i = 2; usable && i <= 4; i++) {
    if (await isFree(`${start}-${i}`)) return `${start}-${i}`;
  }
  for (let i = 0; i < 5; i++) {
    const slug = `${start}-${random()}`;
    if (await isFree(slug)) return slug;
  }
  return `${start}-${Date.now().toString(36)}`;
}

export const isReservedSlug = (slug: string) => TAKEN.has(slug);

type AgencyTable = {
  agency: { findUnique(args: { where: { subdomain: string }; select: { id: true } }): PromiseLike<{ id: string } | null> };
};

/** The web name a new agency gets by itself. */
export const slugForAgency = (db: AgencyTable, name: string) =>
  freeSlug(name, async (subdomain) => !(await db.agency.findUnique({ where: { subdomain }, select: { id: true } })));
