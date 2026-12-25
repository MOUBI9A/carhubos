/** Accounts of the built-in demo company. Their numbers are samples, so we say so. */
export const isDemoAccount = (email?: string | null) => !!email?.toLowerCase().endsWith('@carhub.os');
