# Pricing — rate tiers, seasonality, duration and vehicle class

Port of PR #9 (`feat(pricing): rate tiers — season, duration and vehicle
class`) onto current `main`, integrating with the `RentalPricingEngine`
that already existed there. `Car.pricePerDay` remains the base rate; rules
adjust it on three axes: **when** (season), **how long** (duration) and
**what** (vehicle class / specific car).

## One engine, quote == booking

`GET /pricing/quote` (bookings and pricing controllers), `GET /pricing/rules`
quote, and `BookingsService.create` all price through
`RentalPricingEngine.calculateWithRules` via `PricingService.quote`.
There is no second pricing path. Before this port, `create()` charged a flat
`pricePerDay × days` while the quote endpoint applied hardcoded discounts —
the two could disagree. They cannot now: the booking total is the quote total.

## Stacking and eligibility semantics (from PR #9)

```
total = (sum of per-day rates)          ← seasonal pass, per day
        then ONE duration adjustment    ← applied once to that subtotal
```

- **Seasonal rules apply per day (UTC calendar dates, inclusive windows).**
  A rental straddling a boundary is split: days inside the window get the
  rule, days outside don't. Keying a whole booking off its start or end date
  would be gameable; per-day is not.
- **Rules of a kind never stack.** Exactly one seasonal rule wins each day
  and exactly one duration rule wins the rental. Winner selection:
  higher `priority` → higher specificity (`car` > `vehicleClass` >
  agency-wide) → lowest `id` (deterministic). Two +20% rules never compound
  into +44%.
- **Duration combines with season by construction**: the duration percentage
  applies to the seasonal-adjusted subtotal. That is the only cross-kind
  interaction.
- A rule only applies when its scope matches the car: `carId` pin, or
  `vehicleClass` equal to the car's class. A null field means "any"; an
  unclassified car (`vehicleClass = null`) only matches agency-wide rules.
- `PERCENT` rules scale the rate (signed: `+20` = +20%, `-10` = −10%);
  `FIXED_DAILY` replaces the daily rate (seasonal) or sets the flat effective
  daily rate for the rental (duration). A rule can never produce a negative
  price: the engine clamps at 0 and the DTO rejects `PERCENT < -100` and
  negative fixed rates.
- All money is `Prisma.Decimal`; each daily rate rounds to 2dp individually
  so the breakdown sums exactly to the subtotal. Moroccan VAT (20%) is
  **inclusive**: `taxAmount = total × 20/120`, invoice amount stays == total.

## Built-in universal defaults (founder decision, 2026-12-08)

These were previously hardcoded in the engine (and, in `create()`, not
applied at all). They now exist as lowest-priority rules
(`DEFAULT_RATE_RULE_PRIORITY = -1000`, expanded per rental year in code):

| Rule | Eligibility | Adjustment |
|---|---|---|
| Weekly | 7–29 days | −10% on subtotal |
| Monthly | ≥ 30 days | −20% on subtotal |
| Peak summer | 1 Jul – 31 Aug, every year | +20% per day |

Precedence consequences, by design:

- Any DB rule (DTO requires `priority >= 0`) beats a default **of the same
  kind** where both match — selection is one-winner-per-kind, so e.g. an
  agency weekly rule of −15% (min 7) also wins at 30 days over the default
  monthly −20%. Bound such a rule with `maxDays` if that is not intended.
- Where no DB rule matches (different class, no rules configured, dates
  outside every window), the default is the fallback. There are deliberately
  **no per-class default price levels**: defaults are percentages of each
  car's own `pricePerDay`.
- To neutralise a default, configure a 0% rule that wins over it (e.g. a
  `+0%` seasonal rule spanning Jul–Aug). The pure engine
  (`calculateWithRules` with an explicit empty list) still prices flat —
  defaults are merged only by `PricingService.quote`.

## API

| Endpoint | Capability | Purpose |
|---|---|---|
| `GET /pricing/rules` | `settings.manage` | List agency rules |
| `POST/PUT/DELETE /pricing/rules[/:id]` | `settings.manage` | CRUD (audit-logged) |
| `PATCH /pricing/cars/:carId/class` | `fleet.manage` | Set/clear `Car.vehicleClass` |
| `GET /pricing/quote` | `booking.create` | Quote (same engine as booking) |
| `GET /bookings/pricing/quote` | `booking.view` | Legacy quote path, same engine |

Deviations from the original PR #9, forced by current `main`:

- Single engine: PR #9's `PricingService` math lives in the pre-existing
  `RentalPricingEngine` (extended with `calculateWithRules`); the ported
  `PricingService` is the DB/defaults-merging wrapper. Legacy return fields
  (`effectiveDailyRate`, `durationTier`, `seasonalMultiplier`, `subtotalHt`,
  `taxAmount`, `totalPriceMad`) are preserved, plus PR #9 additions
  (`breakdown`, `durationRuleId/Name`, `durationAdjustment`,
  `subtotalBeforeDuration`).
- Seasonality is per-day UTC (PR #9), replacing main's midpoint-of-rental
  month check. A rental straddling Jun/Jul or Aug/Sep boundaries prices
  differently (correctly) from the old behaviour.
- The old `GET /bookings/pricing/quote?seasonality=` opt-in is removed: with
  seasonality off by default it made quotes disagree with bookings.
- Frontend settings UI from PR #9 is not ported in this slice; the API is
  ready for it. `Car.vehicleClass` is settable via the API above.
