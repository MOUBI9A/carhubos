/**
 * Plain words for the codes the server stores. Every word is a key of the short-text
 * dictionary (i18n/tx.ts), so call `tx(word(ROLE, member.role))`.
 */
export const ROLE: Record<string, string> = {
  ROOT_ADMIN: 'CarHub admin',
  OWNER: 'Owner',
  MANAGER: 'Manager',
  AGENT: 'Agent',
  RENTER: 'Client',
  'Diagnostic technician': 'Mechanic',
};

export const SUBSCRIPTION: Record<string, string> = {
  TRIAL: 'Free trial',
  ACTIVE: 'Live',
  PAST_DUE: 'Payment late',
  SUSPENDED: 'Paused',
  CANCELED: 'Stopped',
  NONE: 'No plan',
};

export const PLAN: Record<string, string> = {
  BETA: 'Beta, everything free',
  FREE: 'Free',
  MINI: 'Mini',
  STARTER: 'Starter',
  PRO: 'Pro',
  BUSINESS: 'Business',
  ENTERPRISE: 'Enterprise',
};

export const PAPER: Record<string, string> = {
  CIN: 'ID card',
  CIN_FRONT: 'ID card, front',
  CIN_BACK: 'ID card, back',
  DRIVING_LICENSE: 'Driving licence',
  PASSPORT: 'Passport',
  INSURANCE: 'Insurance',
  TECHNICAL_INSPECTION: 'Technical inspection',
  VISITE_TECHNIQUE: 'Technical inspection',
  VIGNETTE: 'Road tax',
  CARTE_GRISE: 'Registration card',
  OTHER: 'Other',
};

export const CAR_KIND: Record<string, string> = {
  ANY: 'Any car',
  ECONOMY: 'Small car',
  COMPACT: 'Family car',
  SUV: 'Big car (SUV)',
  VAN: 'Van',
  LUXURY: 'Luxury car',
};

/** What a rule waits for, and what it does. Only what the server really runs is offered. */
export const RULE_WHEN: Record<string, string> = {
  BOOKING_CREATED: 'there is a new booking',
  BOOKING_COMPLETED: 'a car comes back',
  DOCUMENT_EXPIRING_7D: 'a paper ends within 7 days',
  RETURN_OVERDUE_2H: 'a car is late',
  RETURN_OVERDUE_1H: 'a car is late',
  DOCUMENT_EXPIRED: 'a paper is out of date',
  DOCUMENT_EXPIRING_14D: 'a paper ends in 14 days, and again in 3 days',
  RETURN_IN_2D: 'a client brings the car back in 2 days',
};

export const RULE_THEN: Record<string, string> = {
  CREATE_MAINTENANCE_TASK: 'add a task for the team',
  NOTIFY_OWNER: 'tell the owner (bell)',
  HARD_LOCK_ASSET: 'stop new bookings for this car',
  CREATE_URGENT_TASK: 'add an urgent task for the team',
  EMAIL_OWNER: 'email the owner, with a button to the website that renews it',
  EMAIL_CLIENT: 'email the client a reminder',
};

/** What happened, for the activity history. */
export const EVENT: Record<string, string> = {
  CREATE_BOOKING: 'New booking',
  UPDATE_BOOKING_STATUS: 'Booking changed',
  CHANGE_BOOKING: 'Days, car or price changed',
  BOOKING_HANDOVER: 'Place or hour of a rental changed',
  MONEY_BACK: 'Money given back',
  LATE_FEE_CHARGE: 'Late fee added',
  EXTEND_BOOKING: 'More days given',
  REFUSE_EXTENSION: 'More days refused',
  CREATE_CAR: 'Car added',
  UPDATE_CAR: 'Car changed',
  DELETE_CAR: 'Car deleted',
  CHANGE_PRICE: 'Price changed',
  BLACKLIST_CUSTOMER: 'Client blocked',
  CREATE_BLACKLIST_ENTRY: 'Client blocked',
  UNBLACKLIST_CUSTOMER: 'Client unblocked',
  LIFT_BLACKLIST_ENTRY: 'Client unblocked',
  TRUST_OVERRIDE: 'Warning ignored by a manager',
  CAPTURE_DEPOSIT: 'Deposit taken',
  HOLD_DEPOSIT: 'Deposit held',
  ADD_STAFF: 'Person added to the team',
  CHANGE_RIGHTS: 'Rights changed',
  REMOVE_STAFF: 'Person removed from the team',
  MONEY_RECEIVED: 'Money received',
  MONEY_CHECKED: 'Money checked',
  UPDATE_CUSTOMER: 'Client changed',
  DELETE_CUSTOMER: 'Client deleted',
  ADD_EXPENSE: 'Expense added',
  CHANGE_EXPENSE: 'Expense changed',
  DELETE_EXPENSE: 'Expense deleted',
  CLAIM_DEPOSIT: 'Deposit used',
  RETURN_DEPOSIT: 'Deposit given back',
  CREATE_WORK_ORDER: 'Repair added',
  UPDATE_WORK_ORDER_STATUS: 'Repair updated',
  VERIFY_WORK_ORDER: 'Repair checked',
  WORK_ORDER_CUSTOMER_APPROVED: 'Repair accepted by the client',
  UPDATE_WEBSITE: 'Website changed',
  CHANGE_PRICES: 'Prices changed',
  SIGN_CONTRACT: 'Contract signed',
  ADD_CLIENT_PAPER: 'Photo of a client paper added',
  SEE_CLIENT_PAPER: 'Photo of a client paper opened',
  REMOVE_CLIENT_PAPER: 'Photo of a client paper deleted',
  IMPORT_CUSTOMERS: 'Clients added from Excel',
  IMPORT_OLD_RENTALS: 'Old rentals added from Excel',
  ADD_OLD_RENTAL: 'Old rental added',
  REMOVE_OLD_RENTAL: 'Old rental deleted',
  SPECIAL_PRICE: 'Special price given',
  MAKE_INVOICE: 'Invoice made',
  CANCEL_INVOICE: 'Invoice cancelled',
  ADD_EXTRA: 'Cost added to a bill',
  REMOVE_EXTRA: 'Cost taken off a bill',
  ADD_FINE: 'Fine added',
  CHARGE_FINE: 'Fine put on a bill',
  REMOVE_FINE: 'Fine deleted',
  ONBOARDING_COMPLETED: 'Agency set up',
  TENANT_PROVISION: 'Agency added',
  SUBSCRIPTION_UPDATE: 'Plan changed',
  PLAN_ORDER: 'Plan ordered',
  PLAN_STOP: 'Free plan chosen',
  PLAN_KEEP: 'Plan kept',
  PAYMENT_SENT: 'Payment sent',
  PAYMENT_REFUSED: 'Payment not found',
  CONNECT_DOMAIN: 'Own domain added',
  REMOVE_DOMAIN: 'Own domain removed',
  PLATFORM_INVOICE_ISSUE: 'Invoice sent',
  PLATFORM_INVOICE_PAID: 'Invoice paid',
  IMPERSONATE_START: 'CarHub opened the account',
  USER_ACCOUNT_DELETED: 'Account deleted',
};

/** What agencies noticed about a client. */
export const NOTICED: Record<string, string> = {
  PERFECT_RENTER: 'Very good client',
  EARLY_RETURN: 'Came back early',
  POLITE: 'Polite',
  REPEAT_CLIENT: 'Comes back often',
  CLEAN_RETURN: 'Clean car',
  LATE_RETURN: 'Came back late',
  SMOKED_IN_CAR: 'Smoked in the car',
  DIRTY_INTERIOR: 'Dirty car',
  MINOR_DAMAGE: 'Small damage',
  MAJOR_DAMAGE: 'Big damage',
  AGGRESSIVE_DRIVING: 'Dangerous driving',
  UNPAID_DAMAGE: 'Damage not paid',
};

/** Why a client is blocked. */
export const BLOCK_REASON: Record<string, string> = {
  VEHICLE_THEFT_ATTEMPT: 'Tried to steal a car',
  FRAUDULENT_DOCUMENTS: 'False papers',
  MAJOR_UNPAID_FINES: 'Big fines not paid',
  EXTREME_RECKLESS_DRIVING: 'Very dangerous driving',
  SYSTEMATIC_NON_PAYMENT: 'Does not pay',
  IDENTITY_FRAUD: 'Used another name',
  CAR_PARTS_THEFT: 'Took parts of the car',
  UNPAID_DAMAGE: 'Damage not paid',
  OTHER: 'Other reason',
};

export const THING: Record<string, string> = {
  BOOKING: 'Booking',
  CAR: 'Car',
  CUSTOMER: 'Client',
  BLACKLIST_ENTRY: 'Blacklist',
  AGENCY: 'Agency',
  USER: 'Person',
  PAYMENT: 'Payment',
  EXPENSE: 'Expense',
  WORK_ORDER: 'Repair',
  PLATFORM_INVOICE: 'Invoice',
  SUBSCRIPTION: 'Plan',
};

/** The word for `code`, or the code itself made readable: "PAST_DUE" → "Past due". */
export function word(words: Record<string, string>, code: string | null | undefined): string {
  if (!code) return '—';
  if (/[a-z]/.test(code)) return words[code] ?? code; // already words, e.g. "Front desk"
  const text = code.replace(/_/g, ' ').toLowerCase();
  return words[code] ?? text.charAt(0).toUpperCase() + text.slice(1);
}
