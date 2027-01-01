import { mayUse } from '../common/may-use';

/** Without the right to see clients: who it is and how to call, for handing over the car. No papers, no address. */
const CONTACT = ['id', 'firstName', 'lastName', 'phone', 'status'] as const;

/** A booking, without what this person may not see: what the car earns, and the papers of the client. */
export function seenBy<T extends object>(user: { rights?: Set<string> }, booking: T): T {
  const row = booking as { car?: unknown; customer?: unknown };
  const out = { ...row };
  if (row.car && !mayUse(user, 'finance.view')) {
    const { currentRoi: _roi, ...car } = row.car as { currentRoi?: number };
    out.car = car;
  }
  if (row.customer && !mayUse(user, 'customer.view')) {
    const c = row.customer as Record<string, unknown>;
    out.customer = Object.fromEntries(CONTACT.map((k) => [k, c[k]]));
  }
  return out as T;
}
