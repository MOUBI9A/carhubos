import { Prisma } from '@prisma/client';
import { PricingService } from './pricing.service';
import type { RateRuleRow } from '../bookings/pricing/rental-pricing.engine';

/**
 * PricingService merges the agency's DB rules over the built-in universal
 * defaults. These tests pin that precedence: DB rules win per kind where
 * they match; defaults are the fallback everywhere else (including cars
 * whose class no DB rule targets). The pure layer (quoteWithRules) adds no
 * defaults — that distinction is the PR #9 "no rules = flat" behaviour,
 * preserved at the layer where it is exact.
 */
const D = (v: string | number) => new Prisma.Decimal(v);
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

function dbRule(over: Partial<RateRuleRow> = {}): RateRuleRow {
  return {
    id: 'db-1',
    name: 'db rule',
    kind: 'SEASONAL',
    active: true,
    priority: 0,
    vehicleClass: null,
    carId: null,
    startDate: null,
    endDate: null,
    minDays: null,
    maxDays: null,
    adjustmentType: 'PERCENT',
    adjustmentValue: D(0),
    ...over,
  };
}

function svcWithRules(rows: RateRuleRow[]) {
  const findMany = jest.fn().mockResolvedValue(rows);
  const prisma = { rateRule: { findMany } };
  return { svc: new PricingService(prisma as any), findMany };
}

const CAR = { id: 'car-1', vehicleClass: 'ECONOMY' as string | null, pricePerDay: D('400.00') };

describe('PricingService.quote — defaults with no DB rules', () => {
  it('applies founder defaults: Jul/Aug +20% per day, weekly -10%, monthly -20%', async () => {
    const { svc, findMany } = svcWithRules([]);
    const july = await svc.quote('agency-1', CAR, day('2026-07-10'), day('2026-07-12'));
    expect(july.totalPriceMad.toFixed(2)).toBe('960.00'); // 480 × 2
    const weekly = await svc.quote('agency-1', CAR, day('2026-04-01'), day('2026-04-08'));
    expect(weekly.totalPriceMad.toFixed(2)).toBe('2520.00'); // 360 × 7
    const monthly = await svc.quote('agency-1', CAR, day('2026-04-01'), day('2026-05-01'));
    expect(monthly.totalPriceMad.toFixed(2)).toBe('9600.00'); // 320 × 30
    expect(findMany).toHaveBeenCalledWith({ where: { agencyId: 'agency-1', active: true } });
  });

  it('combined: seasonal subtotal then ONE duration adjustment', async () => {
    const { svc } = svcWithRules([]);
    const q = await svc.quote('agency-1', CAR, day('2026-07-01'), day('2026-07-15'));
    // 14 days × 480 (Jul +20%) = 6720 subtotal, −10% weekly → 6048
    expect(q.subtotalBeforeDuration.toFixed(2)).toBe('6720.00');
    expect(q.durationAdjustment.toFixed(2)).toBe('-672.00');
    expect(q.totalPriceMad.toFixed(2)).toBe('6048.00');
    expect(q.taxAmount.toFixed(2)).toBe('1008.00'); // VAT inclusive: 6048 × 20/120
  });
});

describe('PricingService.quote — DB rules override defaults per kind', () => {
  it('a DB seasonal +25% August rule beats the default +20% for August days', async () => {
    const { svc } = svcWithRules([
      dbRule({
        id: 'aug-peak', name: 'August peak',
        startDate: day('2026-08-01'), endDate: day('2026-08-31'),
        adjustmentValue: D(25),
      }),
    ]);
    const q = await svc.quote('agency-1', CAR, day('2026-08-10'), day('2026-08-12'));
    expect(q.totalPriceMad.toFixed(2)).toBe('1000.00'); // 500 × 2, not 480 and not stacked
    expect(q.breakdown[0].appliedRuleId).toBe('aug-peak');
  });

  it('class-scoped DB rule applies to its class; other classes fall back to the universal default', async () => {
    const { svc } = svcWithRules([
      dbRule({
        id: 'suv-peak', name: 'SUV peak', vehicleClass: 'SUV',
        startDate: day('2026-08-01'), endDate: day('2026-08-31'),
        adjustmentValue: D(50),
      }),
    ]);
    const suv = await svc.quote(
      'agency-1', { ...CAR, vehicleClass: 'SUV' }, day('2026-08-10'), day('2026-08-11'),
    );
    expect(suv.totalPriceMad.toFixed(2)).toBe('600.00'); // DB class rule wins
    const economy = await svc.quote('agency-1', CAR, day('2026-08-10'), day('2026-08-11'));
    expect(economy.totalPriceMad.toFixed(2)).toBe('480.00'); // universal default fallback
  });

  it('a DB duration rule overrides the defaults it matches (one winner per kind)', async () => {
    const { svc } = svcWithRules([
      dbRule({
        id: 'wk15', name: 'Weekly -15%', kind: 'DURATION',
        minDays: 7, adjustmentValue: D(-15),
      }),
    ]);
    const weekly = await svc.quote('agency-1', CAR, day('2026-04-01'), day('2026-04-08'));
    expect(weekly.totalPriceMad.toFixed(2)).toBe('2380.00'); // 340 × 7, beats default -10%
    // Documented precedence consequence: the unbounded DB weekly rule also
    // wins at 30 days over the default monthly (one winner, DB priority > default).
    const monthly = await svc.quote('agency-1', CAR, day('2026-04-01'), day('2026-05-01'));
    expect(monthly.durationRuleId).toBe('wk15');
    expect(monthly.totalPriceMad.toFixed(2)).toBe('10200.00'); // 340 × 30
  });

  it('a +0% seasonal DB rule neutralises the default peak for its window', async () => {
    const { svc } = svcWithRules([
      dbRule({
        id: 'no-peak', name: 'No peak', startDate: day('2026-07-01'),
        endDate: day('2026-08-31'), adjustmentValue: D(0),
      }),
    ]);
    const q = await svc.quote('agency-1', CAR, day('2026-07-10'), day('2026-07-11'));
    expect(q.totalPriceMad.toFixed(2)).toBe('400.00');
  });
});

describe('PricingService.quoteWithRules — pure layer adds no defaults', () => {
  it('an ECONOMY car ignores an SUV-only rule and prices flat (no default merged)', () => {
    const { svc } = svcWithRules([]);
    const q = svc.quoteWithRules(CAR, day('2026-08-10'), day('2026-08-11'), [
      dbRule({
        vehicleClass: 'SUV', adjustmentValue: D(50),
        startDate: day('2026-08-01'), endDate: day('2026-08-31'),
      }),
    ]);
    expect(q.totalPriceMad.toFixed(2)).toBe('400.00');
  });
});
