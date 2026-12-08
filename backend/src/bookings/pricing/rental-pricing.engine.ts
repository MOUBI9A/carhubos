import { Prisma } from '@prisma/client';

export type DurationTier = 'STANDARD' | 'WEEKLY' | 'MONTHLY';

export interface PricingOptions {
  city?: string;
  enableSeasonality?: boolean;
  enableDurationTiers?: boolean;
  enableWeekendSurge?: boolean;
}

/**
 * One agency rate rule (PR #9 RateRule model), reduced to the fields the
 * pure engine reads. DB rows from Prisma satisfy this structurally.
 */
export interface RateRuleRow {
  id: string;
  name: string;
  kind: string; // SEASONAL | DURATION
  active: boolean;
  priority: number;
  vehicleClass: string | null;
  carId: string | null;
  startDate: Date | null;
  endDate: Date | null;
  minDays: number | null;
  maxDays: number | null;
  adjustmentType: string; // PERCENT | FIXED_DAILY
  adjustmentValue: Prisma.Decimal;
}

/** One priced day of the rental, kept so a quote can show its work. */
export interface QuoteDay {
  date: string; // YYYY-MM-DD (UTC)
  rate: Prisma.Decimal;
  appliedRuleId: string | null;
  appliedRuleName: string | null;
}

export interface CalculatedRentalPrice {
  days: number;
  dailyBaseRate: Prisma.Decimal;
  /** Rounded average actually charged per day: totalPriceMad / days. */
  effectiveDailyRate: Prisma.Decimal;
  durationTier: DurationTier;
  /** Positive = discount. Derived as -adjustmentValue for a PERCENT duration rule, else 0. */
  durationDiscountPercent: number;
  /**
   * Weighted-average seasonal factor (subtotalBeforeDuration / days / base).
   * Exactly 1 or 1.2 when a rental sits wholly outside/inside peak season;
   * in between for a rental straddling the boundary (per-day pricing).
   */
  seasonalMultiplier: number;
  /** Ex-VAT part of totalPriceMad (20% VAT is inclusive, so this is total - taxAmount). */
  subtotalHt: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  totalPriceMad: Prisma.Decimal;
  /** Sum of the per-day (seasonal-adjusted) rates, before the duration pass. */
  subtotalBeforeDuration: Prisma.Decimal;
  /** Signed money effect of the duration pass: totalPriceMad - subtotalBeforeDuration. */
  durationAdjustment: Prisma.Decimal;
  durationRuleId: string | null;
  durationRuleName: string | null;
  breakdown: QuoteDay[];
}

export type PricedCar = {
  id: string;
  vehicleClass?: string | null;
  pricePerDay: Prisma.Decimal | number | string;
};

/**
 * High Season in Morocco: Peak Summer Tourism & Diaspora Return (July 1 - August 31).
 * Retained for callers that probe a single date; the engine itself now prices
 * seasonality with UTC calendar days (see docs/PRICING.md).
 */
export function isMoroccanHighSeason(date: Date): boolean {
  const month = date.getMonth(); // 0-indexed: 6 = July, 7 = August
  return month === 6 || month === 7;
}

/**
 * Checks if a date falls on a weekend day (Saturday = 6, Sunday = 0).
 */
export function isWeekendDay(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** UTC calendar day key — avoids the host timezone shifting a season edge. */
function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Midnight UTC for the calendar day `d` falls on. */
function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function specificity(rule: RateRuleRow): number {
  if (rule.carId) return 2;
  if (rule.vehicleClass) return 1;
  return 0;
}

/**
 * Picks at most one winner from same-kind candidates: priority, then
 * specificity (car > class > agency-wide), then lowest id. Deterministic
 * all the way down, so the same inputs always price the same.
 */
function pickWinner(candidates: RateRuleRow[]): RateRuleRow | null {
  if (candidates.length === 0) return null;
  return candidates.reduce((best, r) => {
    if (r.priority !== best.priority) return r.priority > best.priority ? r : best;
    const rs = specificity(r);
    const bs = specificity(best);
    if (rs !== bs) return rs > bs ? r : best;
    return r.id < best.id ? r : best;
  });
}

function scopeMatches(
  rule: RateRuleRow,
  car: { id: string; vehicleClass?: string | null },
): boolean {
  if (rule.carId && rule.carId !== car.id) return false;
  if (rule.vehicleClass && rule.vehicleClass !== (car.vehicleClass ?? null)) {
    return false;
  }
  return true;
}

function applyToDailyRate(base: Prisma.Decimal, rule: RateRuleRow): Prisma.Decimal {
  const next =
    rule.adjustmentType === 'FIXED_DAILY'
      ? rule.adjustmentValue
      : base.times(new Prisma.Decimal(100).plus(rule.adjustmentValue)).dividedBy(100);
  // A rule must never produce a negative price — a -150% typo would otherwise
  // hand the customer money (the DTO also rejects it; belt and braces here).
  const clamped = next.lessThan(0) ? new Prisma.Decimal(0) : next;
  return clamped.toDecimalPlaces(2);
}

function tierForDays(days: number, rule: RateRuleRow | null): DurationTier {
  if (!rule) return 'STANDARD';
  if (days >= 30) return 'MONTHLY';
  if (days >= 7) return 'WEEKLY';
  return 'STANDARD';
}

/**
 * Built-in universal defaults (founder decision 2026-12-08), expanded to
 * concrete windows for the years a rental touches:
 *   - weekly:   >= 7 days  (bounded 7–29)  PERCENT -10
 *   - monthly:  >= 30 days                 PERCENT -20
 *   - seasonal: 1 Jul – 31 Aug (every year) PERCENT +20
 *
 * Priority -1000 puts them below every DB rule the API can create
 * (DTO priority is >= 0), so any agency rule of the same kind that matches
 * a day/rental overrides the default for that day/rental, and the defaults
 * are the universal fallback wherever no DB rule matches. No per-class
 * default price levels exist — defaults are class-agnostic percentages
 * applied to the car's own pricePerDay. The weekly rule is capped at 29
 * days so weekly and monthly never compete; the monthly rule is the sole
 * duration winner from day 30.
 */
export const DEFAULT_RATE_RULE_PRIORITY = -1000;

export function defaultRateRulesForRange(start: Date, end: Date): RateRuleRow[] {
  const rules: RateRuleRow[] = [
    {
      id: 'default-weekly',
      name: 'Default weekly -10%',
      kind: 'DURATION',
      active: true,
      priority: DEFAULT_RATE_RULE_PRIORITY,
      vehicleClass: null,
      carId: null,
      startDate: null,
      endDate: null,
      minDays: 7,
      maxDays: 29,
      adjustmentType: 'PERCENT',
      adjustmentValue: new Prisma.Decimal(-10),
    },
    {
      id: 'default-monthly',
      name: 'Default monthly -20%',
      kind: 'DURATION',
      active: true,
      priority: DEFAULT_RATE_RULE_PRIORITY,
      vehicleClass: null,
      carId: null,
      startDate: null,
      endDate: null,
      minDays: 30,
      maxDays: null,
      adjustmentType: 'PERCENT',
      adjustmentValue: new Prisma.Decimal(-20),
    },
  ];

  const firstYear = start.getUTCFullYear();
  const lastYear = end.getUTCFullYear();
  for (let year = firstYear; year <= lastYear; year++) {
    rules.push({
      id: `default-seasonal-${year}`,
      name: 'Default peak summer (Jul-Aug) +20%',
      kind: 'SEASONAL',
      active: true,
      priority: DEFAULT_RATE_RULE_PRIORITY,
      vehicleClass: null,
      carId: null,
      startDate: new Date(Date.UTC(year, 6, 1)), // 1 July
      endDate: new Date(Date.UTC(year, 7, 31)), // 31 August
      minDays: null,
      maxDays: null,
      adjustmentType: 'PERCENT',
      adjustmentValue: new Prisma.Decimal(20),
    });
  }
  return rules;
}

/**
 * Production-grade Moroccan Automotive Rental Pricing Engine.
 *
 * Semantics (PR #9, see docs/PRICING.md):
 * 1. Seasonal rules apply PER DAY on UTC calendar dates; exactly one seasonal
 *    rule wins a day (priority → specificity → id). Rules of a kind never stack.
 * 2. Duration applies ONCE to the per-day subtotal; exactly one duration rule
 *    wins. Duration therefore combines with that day's seasonal outcome, but
 *    two duration rules never compound.
 * 3. Strict Prisma.Decimal arithmetic; daily rates round to 2dp individually.
 * 4. Moroccan 20% VAT is INCLUSIVE: taxAmount = total × 20 / 120.
 */
export class RentalPricingEngine {
  /** Whole rental length in days: ceil of the span, at least 1. */
  static rentalDays(start: Date, end: Date): number {
    return Math.max(
      1,
      Math.ceil(Math.abs(end.getTime() - start.getTime()) / MS_PER_DAY),
    );
  }

  /**
   * Pure rule-aware pricing: pricePerDay is the base, `rules` are the ONLY
   * adjustments considered (no implicit defaults added here — callers that
   * want the founder defaults pass defaultRateRulesForRange(...) merged in,
   * as PricingService.quote does). An empty rule list prices flat
   * pricePerDay × days, exactly as before rate tiers existed.
   */
  static calculateWithRules(
    car: PricedCar,
    startDate: Date,
    endDate: Date,
    rules: RateRuleRow[],
  ): CalculatedRentalPrice {
    const baseDailyRate = new Prisma.Decimal(car.pricePerDay).toDecimalPlaces(2);
    if (baseDailyRate.lt(0)) {
      throw new Error('Base daily rate cannot be negative');
    }

    const days = RentalPricingEngine.rentalDays(startDate, endDate);
    const active = rules.filter((r) => r.active && scopeMatches(r, car));
    const seasonal = active.filter((r) => r.kind === 'SEASONAL');
    const duration = active.filter((r) => r.kind === 'DURATION');

    // ── Per-day pass ────────────────────────────────────────────────
    const breakdown: QuoteDay[] = [];
    let subtotal = new Prisma.Decimal(0);
    const firstDay = startOfUtcDay(startDate);
    for (let i = 0; i < days; i++) {
      const day = new Date(firstDay.getTime() + i * MS_PER_DAY);
      const matches = seasonal.filter((r) => {
        if (r.startDate && day < startOfUtcDay(r.startDate)) return false;
        if (r.endDate && day > startOfUtcDay(r.endDate)) return false;
        return true;
      });
      const winner = pickWinner(matches);
      const rate = winner
        ? applyToDailyRate(baseDailyRate, winner)
        : baseDailyRate;
      breakdown.push({
        date: dayKey(day),
        rate,
        appliedRuleId: winner?.id ?? null,
        appliedRuleName: winner?.name ?? null,
      });
      subtotal = subtotal.plus(rate);
    }
    const subtotalBeforeDuration = subtotal.toDecimalPlaces(2);

    // ── Duration pass (once, on the subtotal) ───────────────────────
    const durationMatches = duration.filter((r) => {
      if (r.minDays !== null && days < r.minDays) return false;
      if (r.maxDays !== null && days > r.maxDays) return false;
      return true;
    });
    const durationRule = pickWinner(durationMatches);

    let total = subtotalBeforeDuration;
    if (durationRule) {
      total =
        durationRule.adjustmentType === 'FIXED_DAILY'
          ? // Flat effective daily rate for the whole rental.
            new Prisma.Decimal(durationRule.adjustmentValue)
              .toDecimalPlaces(2)
              .times(days)
          : subtotalBeforeDuration
              .times(new Prisma.Decimal(100).plus(durationRule.adjustmentValue))
              .dividedBy(100);
      if (total.lessThan(0)) total = new Prisma.Decimal(0);
    }
    const totalPriceMad = total.toDecimalPlaces(2);

    // ── Embedded 20% Moroccan VAT: gross × 20 / 120 ─────────────────
    const taxAmount = totalPriceMad.times(20).dividedBy(120).toDecimalPlaces(2);
    const subtotalHt = totalPriceMad.minus(taxAmount).toDecimalPlaces(2);

    const seasonalMultiplier =
      baseDailyRate.isZero()
        ? 1
        : subtotalBeforeDuration
            .dividedBy(days)
            .dividedBy(baseDailyRate)
            .toNumber();

    return {
      days,
      dailyBaseRate: baseDailyRate,
      effectiveDailyRate: totalPriceMad.dividedBy(days).toDecimalPlaces(2),
      durationTier: tierForDays(days, durationRule),
      durationDiscountPercent:
        durationRule?.adjustmentType === 'PERCENT'
          ? -durationRule.adjustmentValue.toNumber()
          : 0,
      seasonalMultiplier,
      subtotalHt,
      taxAmount,
      totalPriceMad,
      subtotalBeforeDuration,
      durationAdjustment: totalPriceMad.minus(subtotalBeforeDuration).toDecimalPlaces(2),
      durationRuleId: durationRule?.id ?? null,
      durationRuleName: durationRule?.name ?? null,
      breakdown,
    };
  }

  /**
   * Legacy entry point (pre-rate-rules callers/tests): the founder defaults
   * expressed as rules — duration tiers unless enableDurationTiers === false,
   * Jul/Aug seasonality only when enableSeasonality is truthy. Seasonality is
   * now per-day (previously a single midpoint-month factor for the whole
   * rental), which is the PR #9 correction for boundary-straddling rentals.
   */
  static calculate(
    pricePerDay: Prisma.Decimal | number | string,
    startDate: Date,
    endDate: Date,
    options: PricingOptions = {},
  ): CalculatedRentalPrice {
    const baseDailyRate = new Prisma.Decimal(pricePerDay).toDecimalPlaces(2);
    if (baseDailyRate.lt(0)) {
      throw new Error('Base daily rate cannot be negative');
    }
    if (startDate.getTime() >= endDate.getTime()) {
      throw new Error('End date must be strictly after start date');
    }

    const defaults = defaultRateRulesForRange(startDate, endDate).filter((r) => {
      if (r.kind === 'SEASONAL') return options.enableSeasonality === true;
      if (r.kind === 'DURATION') return options.enableDurationTiers !== false;
      return true;
    });

    return RentalPricingEngine.calculateWithRules(
      { id: '', vehicleClass: null, pricePerDay: baseDailyRate },
      startDate,
      endDate,
      defaults,
    );
  }
}
