/**
 * The plans of CarHub: one free, four paid. A JS mirror lives at
 * `prisma/plan-catalog.js` for the seed scripts (raw node cannot import TS) and
 * the live rows come from the migration; prices and limits can be changed later
 * in the admin pages. Prices are MAD per month; a null limit means no limit.
 *
 * BETA is not for sale: it is what everybody has until the sales are open
 * (admin → Payments), and it never blocks anything.
 */

/** What a plan can unlock beside its numbers. `*` (only on BETA) means everything. */
export const PLATFORM_FEATURES = [
  'trust_network', // client score and blacklist: in every plan, the network is for all
  'own_domain', // www.my-agency.ma instead of my-agency.carhub.codes
  'no_branding', // the website does not say "made with CarHub"
  'hub', // lend and borrow cars between agencies
  'api_access', // webhooks
  'priority_support',
] as const;

export type PlatformFeature = (typeof PLATFORM_FEATURES)[number];

export interface PlanDef {
  key: string;
  name: string;
  description: string;
  priceMonthly: number; // MAD
  maxCars: number | null;
  maxStaff: number | null; // seats incl. owner
  maxBookingsPerMonth: number | null;
  maxEmails: number | null; // automatic emails a month
  maxWhatsapp: number | null; // automatic WhatsApp messages a month
  maxAi: number | null; // photos checked by AI a month
  maxStorageMb: number | null; // photos, videos and papers
  features: string[];
  isPublic: boolean;
  sortOrder: number;
}

export const PLAN_CATALOG: PlanDef[] = [
  { key: 'BETA', name: 'Beta', description: 'Everything, free, until the sales are open.', priceMonthly: 0, maxCars: null, maxStaff: null, maxBookingsPerMonth: null, maxEmails: null, maxWhatsapp: null, maxAi: null, maxStorageMb: null, features: ['*'], isPublic: false, sortOrder: 0 },
  { key: 'FREE', name: 'Free', description: 'To try CarHub with a few cars.', priceMonthly: 0, maxCars: 3, maxStaff: 1, maxBookingsPerMonth: 15, maxEmails: 30, maxWhatsapp: 0, maxAi: 0, maxStorageMb: 200, features: ['trust_network'], isPublic: true, sortOrder: 1 },
  { key: 'MINI', name: 'Mini', description: 'For one person with a small fleet.', priceMonthly: 149, maxCars: 8, maxStaff: 2, maxBookingsPerMonth: 60, maxEmails: 200, maxWhatsapp: 0, maxAi: 0, maxStorageMb: 1000, features: ['trust_network'], isPublic: true, sortOrder: 2 },
  { key: 'STARTER', name: 'Starter', description: 'For a small agency that is starting.', priceMonthly: 299, maxCars: 15, maxStaff: 4, maxBookingsPerMonth: 200, maxEmails: 800, maxWhatsapp: 100, maxAi: 0, maxStorageMb: 3000, features: ['trust_network', 'own_domain'], isPublic: true, sortOrder: 3 },
  { key: 'PRO', name: 'Pro', description: 'For an agency that is growing.', priceMonthly: 799, maxCars: 50, maxStaff: 10, maxBookingsPerMonth: 1000, maxEmails: 4000, maxWhatsapp: 500, maxAi: 300, maxStorageMb: 15000, features: ['trust_network', 'own_domain', 'no_branding', 'hub'], isPublic: true, sortOrder: 4 },
  { key: 'BUSINESS', name: 'Business', description: 'For a large fleet or several branches.', priceMonthly: 1999, maxCars: null, maxStaff: null, maxBookingsPerMonth: null, maxEmails: 15000, maxWhatsapp: 2000, maxAi: 1500, maxStorageMb: 60000, features: ['trust_network', 'own_domain', 'no_branding', 'hub', 'api_access', 'priority_support'], isPublic: true, sortOrder: 5 },
];

/** What an agency has when its trial or its paid time is over. Nothing is ever deleted. */
export const FREE_PLAN_KEY = 'FREE';
/** The plan of the free trial. */
export const TRIAL_PLAN_KEY = 'PRO';
/** Every plan key, for the forms of the CarHub team. */
export const PLAN_KEYS = PLAN_CATALOG.map((p) => p.key);
export const PAID_PLAN_KEYS = PLAN_CATALOG.filter((p) => p.priceMonthly > 0).map((p) => p.key);

/** The plan every agency is provisioned onto during the beta. */
export const DEFAULT_PLAN_KEY = 'BETA';

/** Trial window stamped on new subscriptions (founder decision: 14 days). */
export const TRIAL_DAYS = 14;

/** Subscription lifecycle states. */
export const SUBSCRIPTION_STATUSES = [
  'TRIAL',
  'ACTIVE',
  'PAST_DUE',
  'SUSPENDED',
  'CANCELED',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** States in which the tenant may keep operating the product. */
export const OPERATING_STATUSES: SubscriptionStatus[] = [
  'TRIAL',
  'ACTIVE',
  'PAST_DUE', // still operating, but dunning — a grace window before suspension
];

/** Does a plan's feature list grant `feature`? (`*` grants everything.) */
export function planHasFeature(features: string[], feature: string): boolean {
  return features.includes('*') || features.includes(feature);
}

export function getPlanDef(key: string): PlanDef | undefined {
  return PLAN_CATALOG.find((p) => p.key === key);
}
