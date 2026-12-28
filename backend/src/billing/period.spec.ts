import { addMonths, DAY_MS, effective, paidUntil, priceFor } from './period';

const at = (s: string) => new Date(`${s}T10:00:00Z`);
const sub = (over: object) => ({ planKey: 'PRO', status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: null, cancelAtEnd: false, ...over });

describe('what an agency may use today', () => {
  const now = at('2026-12-25');
  it.each([
    ['paid', sub({ currentPeriodEnd: at('2027-01-10') }), 'PRO', 'ACTIVE'],
    ['one day late: everything works', sub({ currentPeriodEnd: at('2026-12-24') }), 'PRO', 'PAST_DUE'],
    ['eight days late: the free plan', sub({ currentPeriodEnd: at('2026-12-17') }), 'FREE', 'ACTIVE'],
    ['wanted to stop: no extra week', sub({ currentPeriodEnd: at('2026-12-24'), cancelAtEnd: true }), 'FREE', 'ACTIVE'],
    ['trial', sub({ status: 'TRIAL', trialEndsAt: at('2026-12-26') }), 'PRO', 'TRIAL'],
    ['trial over', sub({ status: 'TRIAL', trialEndsAt: at('2026-12-24') }), 'FREE', 'ACTIVE'],
    ['given by the team, no end', sub({}), 'PRO', 'ACTIVE'],
    ['stopped by the team', sub({ status: 'SUSPENDED', currentPeriodEnd: at('2026-01-01') }), 'PRO', 'SUSPENDED'],
  ])('%s', (_, s, planKey, status) => expect(effective(s, true, now)).toMatchObject({ planKey, status }));

  it('nobody loses a plan while nobody can buy one', () => {
    expect(effective(sub({ status: 'TRIAL', trialEndsAt: at('2026-01-01') }), false, now)).toMatchObject({ planKey: 'PRO', status: 'TRIAL' });
  });
});

describe('how long a payment lasts', () => {
  const now = at('2026-12-25');
  const days = (d: Date) => Math.round((d.getTime() - now.getTime()) / DAY_MS);
  const base = { now, end: null as Date | null, samePlan: false, oldRate: 0, newRate: 300, months: 1 };

  it('the first payment starts today', () => expect(paidUntil(base)).toEqual(at('2027-01-25')));
  it('paying early loses no day', () => expect(paidUntil({ ...base, end: at('2027-01-04'), samePlan: true, oldRate: 300 })).toEqual(at('2027-02-04')));
  it('paying some days late starts where the last month ended', () => expect(paidUntil({ ...base, end: at('2026-12-22'), samePlan: true, oldRate: 300 })).toEqual(at('2027-01-22')));
  it('coming back after a long time starts today', () => expect(paidUntil({ ...base, end: at('2026-10-01'), samePlan: true, oldRate: 300 })).toEqual(at('2027-01-25')));
  it('a bigger plan: 20 days at 300 are 10 days at 600', () => expect(days(paidUntil({ ...base, end: new Date(now.getTime() + 20 * DAY_MS), oldRate: 300, newRate: 600 }))).toBe(31 + 10));
  it('a smaller plan gives more days', () => expect(days(paidUntil({ ...base, end: new Date(now.getTime() + 10 * DAY_MS), oldRate: 600, newRate: 300 }))).toBe(31 + 20));
  it('the end of January plus one month', () => expect(addMonths(at('2027-01-31'), 1)).toEqual(at('2027-02-28')));
  it('a year costs ten months', () => expect([priceFor(299, 1), priceFor(299, 12)]).toEqual([299, 2990]));
});
