/**
 * JS mirror of src/common/plans.ts PLAN_CATALOG for the seed scripts (which run
 * as raw node and can't import TS). Keep in sync with the TS source of truth.
 * Prices are MAD per month; null limit = no limit.
 */
const PLAN_CATALOG = [
  { key: 'BETA', name: 'Beta', description: 'Everything, free, until the sales are open.', priceMonthly: 0, maxCars: null, maxStaff: null, maxBookingsPerMonth: null, maxEmails: null, maxWhatsapp: null, maxAi: null, maxStorageMb: null, features: ['*'], isPublic: false, sortOrder: 0 },
  { key: 'FREE', name: 'Free', description: 'To try CarHub with a few cars.', priceMonthly: 0, maxCars: 3, maxStaff: 1, maxBookingsPerMonth: 15, maxEmails: 30, maxWhatsapp: 0, maxAi: 0, maxStorageMb: 200, features: ['trust_network'], isPublic: true, sortOrder: 1 },
  { key: 'MINI', name: 'Mini', description: 'For one person with a small fleet.', priceMonthly: 149, maxCars: 8, maxStaff: 2, maxBookingsPerMonth: 60, maxEmails: 200, maxWhatsapp: 0, maxAi: 0, maxStorageMb: 1000, features: ['trust_network'], isPublic: true, sortOrder: 2 },
  { key: 'STARTER', name: 'Starter', description: 'For a small agency that is starting.', priceMonthly: 299, maxCars: 15, maxStaff: 4, maxBookingsPerMonth: 200, maxEmails: 800, maxWhatsapp: 100, maxAi: 0, maxStorageMb: 3000, features: ['trust_network', 'own_domain'], isPublic: true, sortOrder: 3 },
  { key: 'PRO', name: 'Pro', description: 'For an agency that is growing.', priceMonthly: 799, maxCars: 50, maxStaff: 10, maxBookingsPerMonth: 1000, maxEmails: 4000, maxWhatsapp: 500, maxAi: 300, maxStorageMb: 15000, features: ['trust_network', 'own_domain', 'no_branding', 'hub'], isPublic: true, sortOrder: 4 },
  { key: 'BUSINESS', name: 'Business', description: 'For a large fleet or several branches.', priceMonthly: 1999, maxCars: null, maxStaff: null, maxBookingsPerMonth: null, maxEmails: 15000, maxWhatsapp: 2000, maxAi: 1500, maxStorageMb: 60000, features: ['trust_network', 'own_domain', 'no_branding', 'hub', 'api_access', 'priority_support'], isPublic: true, sortOrder: 5 },
];

const DEFAULT_PLAN_KEY = 'BETA';
const TRIAL_DAYS = 14;

module.exports = { PLAN_CATALOG, DEFAULT_PLAN_KEY, TRIAL_DAYS };
