import { Prisma } from '@prisma/client';
import {
  RentalPricingEngine,
  defaultRateRulesForRange,
  type RateRuleRow,
} from './rental-pricing.engine';

describe('RentalPricingEngine — Moroccan Automotive Seasonality & Rate Tiers', () => {
  it('calculates standard short-term rental (1–6 days) without duration discount', () => {
    const start = new Date('2026-03-10T10:00:00Z');
    const end = new Date('2026-03-13T10:00:00Z'); // 3 days
    const baseDailyRate = new Prisma.Decimal('400.00');

    const result = RentalPricingEngine.calculate(baseDailyRate, start, end);

    expect(result.days).toBe(3);
    expect(result.durationTier).toBe('STANDARD');
    expect(result.durationDiscountPercent).toBe(0);
    expect(result.effectiveDailyRate.toString()).toBe('400');
    expect(result.totalPriceMad.toString()).toBe('1200');
    // 20% inclusive VAT: 1200 * 20 / 120 = 200 MAD
    expect(result.taxAmount.toString()).toBe('200');
    // Subtotal HT: 1200 - 200 = 1000 MAD
    expect(result.subtotalHt.toString()).toBe('1000');
  });

  it('applies weekly tier 10% discount for rentals between 7 and 29 days', () => {
    const start = new Date('2026-04-01T10:00:00Z');
    const end = new Date('2026-04-08T10:00:00Z'); // 7 days
    const baseDailyRate = new Prisma.Decimal('500.00');

    const result = RentalPricingEngine.calculate(baseDailyRate, start, end);

    expect(result.days).toBe(7);
    expect(result.durationTier).toBe('WEEKLY');
    expect(result.durationDiscountPercent).toBe(10);
    // 500 * 0.90 = 450 MAD/day
    expect(result.effectiveDailyRate.toString()).toBe('450');
    // 450 * 7 = 3150 MAD
    expect(result.totalPriceMad.toString()).toBe('3150');
    // VAT: 3150 * 20 / 120 = 525 MAD
    expect(result.taxAmount.toString()).toBe('525');
    expect(result.subtotalHt.toString()).toBe('2625');
  });

  it('applies monthly tier 20% discount for rentals >= 30 days', () => {
    const start = new Date('2026-05-01T10:00:00Z');
    const end = new Date('2026-05-31T10:00:00Z'); // 30 days
    const baseDailyRate = new Prisma.Decimal('350.00');

    const result = RentalPricingEngine.calculate(baseDailyRate, start, end);

    expect(result.days).toBe(30);
    expect(result.durationTier).toBe('MONTHLY');
    expect(result.durationDiscountPercent).toBe(20);
    // 350 * 0.80 = 280 MAD/day
    expect(result.effectiveDailyRate.toString()).toBe('280');
    // 280 * 30 = 8400 MAD
    expect(result.totalPriceMad.toString()).toBe('8400');
    // VAT: 8400 * 20 / 120 = 1400 MAD
    expect(result.taxAmount.toString()).toBe('1400');
  });

  it('applies Moroccan Summer High Season (+20% surge) in July/August', () => {
    const start = new Date('2026-07-10T10:00:00Z');
    const end = new Date('2026-07-15T10:00:00Z'); // 5 days in peak July
    const baseDailyRate = new Prisma.Decimal('400.00');

    const result = RentalPricingEngine.calculate(baseDailyRate, start, end, {
      enableSeasonality: true,
    });

    expect(result.days).toBe(5);
    expect(result.seasonalMultiplier).toBe(1.2);
    // 400 * 1.20 = 480 MAD/day
    expect(result.effectiveDailyRate.toString()).toBe('480');
    // 480 * 5 = 2400 MAD
    expect(result.totalPriceMad.toString()).toBe('2400');
    // VAT: 2400 * 20 / 120 = 400 MAD
    expect(result.taxAmount.toString()).toBe('400');
  });

  it('combines duration tier discount with summer seasonality cleanly in Decimal space', () => {
    const start = new Date('2026-07-01T10:00:00Z');
    const end = new Date('2026-07-15T10:00:00Z'); // 14 days (Weekly tier + Peak summer)
    const baseDailyRate = new Prisma.Decimal('600.00');

    const result = RentalPricingEngine.calculate(baseDailyRate, start, end, {
      enableSeasonality: true,
    });

    expect(result.days).toBe(14);
    expect(result.durationTier).toBe('WEEKLY');
    // 600 * 0.90 * 1.20 = 648 MAD/day
    expect(result.effectiveDailyRate.toString()).toBe('648');
    // 648 * 14 = 9072 MAD
    expect(result.totalPriceMad.toString()).toBe('9072');
  });

  it('preserves exact Decimal arithmetic under odd daily rates without float drift', () => {
    const start = new Date('2026-09-01T10:00:00Z');
    const end = new Date('2026-09-04T10:00:00Z'); // 3 days
    const baseDailyRate = new Prisma.Decimal('333.33');

    const result = RentalPricingEngine.calculate(baseDailyRate, start, end);

    // 333.33 * 3 = 999.99 (NEVER 999.9900000000001)
    expect(result.totalPriceMad.toString()).toBe('999.99');
    // VAT: 999.99 * 20 / 120 = 166.665 -> rounds to 166.67 MAD
    expect(result.taxAmount.toString()).toBe('166.67');
  });

  it('rejects invalid inputs with descriptive errors', () => {
    const start = new Date('2026-05-10T10:00:00Z');
    const end = new Date('2026-05-09T10:00:00Z'); // end before start

    expect(() => RentalPricingEngine.calculate('400', start, end)).toThrow(
      'End date must be strictly after start date',
    );

    expect(() =>
      RentalPricingEngine.calculate('-100', start, new Date('2026-05-12T10:00:00Z')),
    ).toThrow('Base daily rate cannot be negative');
  });
});

/**
 * PR #9 port — rule semantics, founder-default boundaries, class fallback.
 * Pure-engine tests: calculateWithRules applies exactly the rules it is
 * given (no implicit defaults); calculate() applies the founder defaults
 * selected by its legacy flags.
 */
const D = (v: string | number) => new Prisma.Decimal(v);
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

function rule(over: Partial<RateRuleRow> = {}): RateRuleRow {
  return {
    id: 'r1',
    name: 'rule',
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

const SUV_CAR = { id: 'car-1', vehicleClass: 'SUV', pricePerDay: D('400.00') };

describe('calculateWithRules — PR9 semantics (no implicit defaults)', () => {
  it('prices flat pricePerDay × days with no rules', () => {
    const q = RentalPricingEngine.calculateWithRules(
      SUV_CAR, day('2026-03-01'), day('2026-03-04'), [],
    );
    expect(q.days).toBe(3);
    expect(q.totalPriceMad.toFixed(2)).toBe('1200.00');
    expect(q.durationRuleId).toBeNull();
    expect(q.breakdown.every((d) => d.appliedRuleId === null)).toBe(true);
  });

  it('splits a season-boundary rental per day and breakdown sums to subtotal', () => {
    const peak = rule({
      id: 'peak', name: 'August peak', kind: 'SEASONAL',
      startDate: day('2026-08-01'), endDate: day('2026-08-31'),
      adjustmentValue: D(25),
    });
    const q = RentalPricingEngine.calculateWithRules(
      SUV_CAR, day('2026-07-30'), day('2026-08-03'), [peak],
    );
    expect(q.breakdown.map((d) => d.rate.toFixed(2))).toEqual([
      '400.00', '400.00', '500.00', '500.00',
    ]);
    const sum = q.breakdown.reduce((acc, d) => acc.plus(d.rate), D(0));
    expect(sum.toFixed(2)).toBe(q.subtotalBeforeDuration.toFixed(2));
    expect(q.totalPriceMad.toFixed(2)).toBe('1800.00');
  });

  it('never stacks rules of a kind — one winner per day', () => {
    const base = { startDate: day('2026-08-01'), endDate: day('2026-08-31') };
    const a = rule({ id: 'a', name: 'A', adjustmentValue: D(20), ...base });
    const b = rule({ id: 'b', name: 'B', adjustmentValue: D(20), priority: 1, ...base });
    const q = RentalPricingEngine.calculateWithRules(
      SUV_CAR, day('2026-08-10'), day('2026-08-11'), [a, b],
    );
    expect(q.totalPriceMad.toFixed(2)).toBe('480.00'); // not 576 stacked
    expect(q.breakdown[0].appliedRuleName).toBe('B');
  });

  it('breaks ties by specificity (car > class > agency) then lowest id', () => {
    const base = { startDate: day('2026-08-01'), endDate: day('2026-08-31') };
    const wide = rule({ id: 'w', name: 'wide', adjustmentValue: D(10), ...base });
    const cls = rule({ id: 'c', name: 'class', adjustmentValue: D(20), vehicleClass: 'SUV', ...base });
    const one = rule({ id: 'o', name: 'car', adjustmentValue: D(30), carId: 'car-1', ...base });
    expect(
      RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-08-10'), day('2026-08-11'), [wide, cls])
        .breakdown[0].appliedRuleName,
    ).toBe('class');
    expect(
      RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-08-10'), day('2026-08-11'), [wide, cls, one])
        .breakdown[0].appliedRuleName,
    ).toBe('car');
    const x = rule({ id: 'bbb', name: 'X', adjustmentValue: D(10), ...base });
    const y = rule({ id: 'aaa', name: 'Y', adjustmentValue: D(90), ...base });
    const fwd = RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-08-10'), day('2026-08-11'), [x, y]);
    const rev = RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-08-10'), day('2026-08-11'), [y, x]);
    expect(fwd.breakdown[0].appliedRuleName).toBe('Y');
    expect(rev.totalPriceMad.toFixed(2)).toBe(fwd.totalPriceMad.toFixed(2));
  });

  it('skips rules scoped to another class/car; unclassified cars match only universal', () => {
    const base = { startDate: day('2026-08-01'), endDate: day('2026-08-31') };
    const luxury = rule({ vehicleClass: 'LUXURY', adjustmentValue: D(50), ...base });
    const otherCar = rule({ carId: 'car-999', adjustmentValue: D(50), ...base });
    expect(
      RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-08-10'), day('2026-08-11'), [luxury])
        .totalPriceMad.toFixed(2),
    ).toBe('400.00');
    expect(
      RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-08-10'), day('2026-08-11'), [otherCar])
        .totalPriceMad.toFixed(2),
    ).toBe('400.00');
    const unclassified = { ...SUV_CAR, vehicleClass: null };
    const suvOnly = rule({ vehicleClass: 'SUV', adjustmentValue: D(50), ...base });
    expect(
      RentalPricingEngine.calculateWithRules(unclassified, day('2026-08-10'), day('2026-08-11'), [suvOnly])
        .totalPriceMad.toFixed(2),
    ).toBe('400.00');
  });

  it('duration: one winner, applied once; FIXED_DAILY sets the flat rate', () => {
    const weekly = rule({ id: 'wk', name: 'Weekly', kind: 'DURATION', minDays: 7, adjustmentValue: D(-10) });
    const monthly = rule({ id: 'mo', name: 'Monthly', kind: 'DURATION', minDays: 30, priority: 5, adjustmentValue: D(-20) });
    const below = RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-03-01'), day('2026-03-04'), [weekly]);
    expect(below.durationRuleId).toBeNull();
    const at30 = RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-03-01'), day('2026-03-31'), [weekly, monthly]);
    expect(at30.durationRuleName).toBe('Monthly');
    expect(at30.durationAdjustment.toFixed(2)).toBe('-2400.00'); // 12000 - 20%
    const flat = rule({
      id: 'flat', name: 'Flat weekly', kind: 'DURATION', minDays: 7,
      adjustmentType: 'FIXED_DAILY', adjustmentValue: D('350.00'),
    });
    const q = RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-03-01'), day('2026-03-08'), [flat]);
    expect(q.totalPriceMad.toFixed(2)).toBe('2450.00'); // 350 × 7, season-independent
  });

  it('clamps nonsense adjustments to zero; ignores inactive rules; FIXED_DAILY trap', () => {
    const broken = rule({ adjustmentValue: D(-150) });
    expect(
      RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-05-01'), day('2026-05-02'), [broken])
        .totalPriceMad.toFixed(2),
    ).toBe('0.00');
    const inactive = rule({
      active: false, adjustmentValue: D(50),
      startDate: day('2026-08-01'), endDate: day('2026-08-31'),
    });
    expect(
      RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-08-10'), day('2026-08-11'), [inactive])
        .totalPriceMad.toFixed(2),
    ).toBe('400.00');
    const flatDaily = rule({
      adjustmentType: 'FIXED_DAILY', adjustmentValue: D('333.33'),
      startDate: day('2026-08-01'), endDate: day('2026-08-31'),
    });
    expect(
      RentalPricingEngine.calculateWithRules(SUV_CAR, day('2026-08-01'), day('2026-08-04'), [flatDaily])
        .totalPriceMad.toFixed(2),
    ).toBe('999.99');
  });
});

describe('founder defaults — duration boundaries 6/7/29/30', () => {
  const base = D('400.00');
  const calc = (s: string, e: string) =>
    RentalPricingEngine.calculate(base, day(s), day(e), { enableSeasonality: true });

  it('6 days: STANDARD, no discount', () => {
    const q = calc('2026-03-01', '2026-03-07');
    expect(q.days).toBe(6);
    expect(q.durationTier).toBe('STANDARD');
    expect(q.totalPriceMad.toFixed(2)).toBe('2400.00');
  });

  it('7 days: WEEKLY -10%', () => {
    const q = calc('2026-03-01', '2026-03-08');
    expect(q.durationTier).toBe('WEEKLY');
    expect(q.durationDiscountPercent).toBe(10);
    expect(q.totalPriceMad.toFixed(2)).toBe('2520.00');
  });

  it('29 days: still WEEKLY (monthly does not leak below 30)', () => {
    const q = calc('2026-03-01', '2026-03-30');
    expect(q.days).toBe(29);
    expect(q.durationTier).toBe('WEEKLY');
    expect(q.totalPriceMad.toFixed(2)).toBe('10440.00'); // 360 × 29
  });

  it('30 days: MONTHLY -20%, and only the monthly rule wins', () => {
    const q = calc('2026-03-01', '2026-03-31');
    expect(q.days).toBe(30);
    expect(q.durationTier).toBe('MONTHLY');
    expect(q.durationRuleId).toBe('default-monthly');
    expect(q.totalPriceMad.toFixed(2)).toBe('9600.00'); // 320 × 30
  });
});

describe('founder defaults — season boundaries Jun30/Jul1/Aug31/Sep1, leap and year', () => {
  const base = D('400.00');
  const oneDay = (iso: string) =>
    RentalPricingEngine.calculate(base, day(iso), new Date(day(iso).getTime() + 86400000), {
      enableSeasonality: true,
    });

  it('Jun 30 base, Jul 1 +20%, Aug 31 +20%, Sep 1 base', () => {
    expect(oneDay('2026-06-30').totalPriceMad.toFixed(2)).toBe('400.00');
    expect(oneDay('2026-07-01').totalPriceMad.toFixed(2)).toBe('480.00');
    expect(oneDay('2026-08-31').totalPriceMad.toFixed(2)).toBe('480.00');
    expect(oneDay('2026-09-01').totalPriceMad.toFixed(2)).toBe('400.00');
  });

  it('straddles both edges per day', () => {
    const intoPeak = RentalPricingEngine.calculate(base, day('2026-06-30'), day('2026-07-02'), { enableSeasonality: true });
    expect(intoPeak.breakdown.map((d) => d.rate.toFixed(2))).toEqual(['400.00', '480.00']);
    const outPeak = RentalPricingEngine.calculate(base, day('2026-08-31'), day('2026-09-02'), { enableSeasonality: true });
    expect(outPeak.breakdown.map((d) => d.rate.toFixed(2))).toEqual(['480.00', '400.00']);
  });

  it('recurs every year and respects leap years', () => {
    expect(oneDay('2027-07-15').totalPriceMad.toFixed(2)).toBe('480.00'); // next year
    expect(oneDay('2028-07-15').totalPriceMad.toFixed(2)).toBe('480.00'); // leap year
    // Feb 29 2028 is a real billed day (2-day rental Feb28→Mar1), no seasonal effect in Feb.
    const leap = RentalPricingEngine.calculate(base, day('2028-02-28'), day('2028-03-01'), { enableSeasonality: true });
    expect(leap.days).toBe(2);
    expect(leap.breakdown.map((d) => d.date)).toEqual(['2028-02-28', '2028-02-29']);
    expect(leap.totalPriceMad.toFixed(2)).toBe('800.00');
  });

  it('default seasonal windows are generated for every year a rental touches', () => {
    const rules = defaultRateRulesForRange(day('2026-12-15'), day('2027-01-15'));
    const ids = rules.map((r) => r.id);
    expect(ids).toContain('default-seasonal-2026');
    expect(ids).toContain('default-seasonal-2027');
    expect(ids).toContain('default-weekly');
    expect(ids).toContain('default-monthly');
  });

  it('per-day Decimal rounding + inclusive VAT on an odd seasonal rate', () => {
    // 333.33 × 1.20 = 399.996 → 400.00/day (rounded per day), ×3 = 1200.00 gross.
    const q = RentalPricingEngine.calculate(D('333.33'), day('2026-07-01'), day('2026-07-04'), {
      enableSeasonality: true,
    });
    expect(q.breakdown.map((d) => d.rate.toFixed(2))).toEqual(['400.00', '400.00', '400.00']);
    expect(q.totalPriceMad.toFixed(2)).toBe('1200.00');
    expect(q.taxAmount.toFixed(2)).toBe('200.00'); // 1200 × 20/120, VAT inclusive
    expect(q.subtotalHt.toFixed(2)).toBe('1000.00');
  });
});
