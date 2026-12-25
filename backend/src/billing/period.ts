import { FREE_PLAN_KEY, type SubscriptionStatus } from '../common/plans';

export const DAY_MS = 86_400_000;
/** After the last paid day everything still works for a week. A transfer takes time. */
export const GRACE_DAYS = 7;
/** Twelve months for the price of ten. */
export const YEAR_PRICE_MONTHS = 10;

export const priceFor = (monthly: number, months: 1 | 12) => (months === 12 ? monthly * YEAR_PRICE_MONTHS : monthly);

/** The same day some months later; 31 January + 1 month is the last day of February. */
export function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next;
}

export interface SubscriptionState {
  planKey: string;
  status: string;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtEnd?: boolean;
}

/**
 * What an agency may use right now. The dates decide, not the daily job, so a job that did not
 * run gives nobody a free month and takes nothing from somebody who paid.
 */
export function effective(sub: SubscriptionState, salesOpen: boolean, now = new Date()): { planKey: string; status: SubscriptionStatus; endsAt: Date | null } {
  const status = sub.status as SubscriptionStatus;
  // Nobody can buy a plan: then nobody loses one either.
  if (!salesOpen) return { planKey: sub.planKey, status, endsAt: sub.currentPeriodEnd };
  if (status === 'TRIAL') {
    const over = !!sub.trialEndsAt && sub.trialEndsAt <= now;
    return over ? { planKey: FREE_PLAN_KEY, status: 'ACTIVE', endsAt: null } : { planKey: sub.planKey, status, endsAt: sub.trialEndsAt };
  }
  const end = sub.currentPeriodEnd;
  if ((status === 'ACTIVE' || status === 'PAST_DUE') && end && end <= now) {
    const stop = sub.cancelAtEnd ? end : new Date(end.getTime() + GRACE_DAYS * DAY_MS);
    return stop <= now ? { planKey: FREE_PLAN_KEY, status: 'ACTIVE', endsAt: null } : { planKey: sub.planKey, status: 'PAST_DUE', endsAt: stop };
  }
  return { planKey: sub.planKey, status, endsAt: end };
}

/**
 * The last day after a payment. Days that are left are never lost: on the same plan they stay,
 * on another plan their money becomes days of the new plan.
 */
export function paidUntil(o: { now: Date; end: Date | null; samePlan: boolean; oldRate: number; newRate: number; months: number }): Date {
  const { now, end, samePlan, oldRate, newRate, months } = o;
  const graceStart = new Date(now.getTime() - GRACE_DAYS * DAY_MS);
  // Same plan, also when the payment comes some days late: the new month starts where the old one ended.
  if (samePlan && end && end > graceStart) return addMonths(end, months);
  const left = end && end > now ? end.getTime() - now.getTime() : 0;
  const credit = left > 0 && oldRate > 0 && newRate > 0 ? Math.round((left * oldRate) / newRate) : 0;
  return new Date(addMonths(now, months).getTime() + credit);
}
