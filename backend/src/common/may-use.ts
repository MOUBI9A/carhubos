/** Does this person have the right? Filled by CapabilitiesGuard, so only on routes that ask for a right; else the answer is no. */
export const mayUse = (user: { rights?: Set<string> } | undefined, right: string): boolean => user?.rights?.has(right) ?? false;
