export interface Website {
  id: string;
  name: string;
  slug: string | null;
  city: string;
  address: string | null;
  businessPhone: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  tagline: string | null;
  about: string | null;
  siteColor: string;
  /** The price of the cheapest car on the website. */
  fromPrice: number | null;
  siteOn: boolean;
  marketOn: boolean;
  isDemo: boolean;
  openDays: number[];
  openFrom: string;
  openTo: string;
  services: string[];
  minAge: number | null;
  licenseYears: number | null;
  instagram: string | null;
  facebook: string | null;
  tiktok: string | null;
  stats: { visits: number; requests: number; waiting: number; cars: number; withPhoto: number };
}

/** The message of the server when it is ours, or a plain sentence. */
export function errorText(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  const first = Array.isArray(message) ? message[0] : message;
  return first || (err instanceof Error && !('response' in err) ? err.message : '') || fallback;
}
