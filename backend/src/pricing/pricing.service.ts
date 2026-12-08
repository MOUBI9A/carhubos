import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  RentalPricingEngine,
  defaultRateRulesForRange,
  type CalculatedRentalPrice,
  type PricedCar,
  type RateRuleRow,
} from '../bookings/pricing/rental-pricing.engine';

export type { RateRuleRow } from '../bookings/pricing/rental-pricing.engine';

/**
 * DB-backed pricing (port of PR #9's PricingService, adapted to the engine
 * that already existed on main: this service fetches rules and merges the
 * built-in universal defaults underneath them; all arithmetic lives in
 * RentalPricingEngine so quote and booking cannot drift apart).
 *
 * Rule precedence per kind (seasonal per day / duration once): DB rules beat
 * the defaults (defaults sit at priority -1000; the DTO only creates
 * priority >= 0), then priority → specificity (car > class > agency) → id.
 * Where no DB rule matches — e.g. a class-scoped rule for another class, or
 * an agency with no rules at all — the universal founder defaults apply:
 * weekly >=7d -10%, monthly >=30d -20%, Jul/Aug +20% per day.
 */
@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Pure pricing with an explicit rule list (adds NO defaults). */
  quoteWithRules(
    car: PricedCar,
    start: Date,
    end: Date,
    rules: RateRuleRow[],
  ): CalculatedRentalPrice {
    return RentalPricingEngine.calculateWithRules(car, start, end, rules);
  }

  static rentalDays(start: Date, end: Date): number {
    return RentalPricingEngine.rentalDays(start, end);
  }

  /** Fetch this agency's active rules, merge the universal defaults, price. */
  async quote(
    agencyId: string,
    car: PricedCar,
    start: Date,
    end: Date,
  ): Promise<CalculatedRentalPrice> {
    const rules = await this.prisma.rateRule.findMany({
      where: { agencyId, active: true },
    });
    return RentalPricingEngine.calculateWithRules(car, start, end, [
      ...(rules as unknown as RateRuleRow[]),
      ...defaultRateRulesForRange(start, end),
    ]);
  }
}
