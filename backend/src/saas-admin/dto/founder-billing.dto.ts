import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PLAN_KEYS, SUBSCRIPTION_STATUSES } from '../../common/plans';

/**
 * Founder changes an agency's subscription: swap plan, force a lifecycle status,
 * and/or extend the trial. All fields optional — send only what changes.
 */
export class UpdateSubscriptionDto {
  @IsOptional()
  @IsString()
  @IsIn(PLAN_KEYS)
  planKey?: string;

  @IsOptional()
  @IsString()
  @IsIn([...SUBSCRIPTION_STATUSES])
  status?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  extendTrialDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/**
 * Founder sets an agency's denormalized subscription tier
 * (`Agency.subscriptionTier`). Constrained to the real plan keys — BETA included,
 * since every agency runs on BETA during the free beta and this must not 400 a
 * legitimate founder action. Mirrors `UpdateSubscriptionDto.planKey`.
 */
export class UpdateTierDto {
  @IsString()
  @IsIn(PLAN_KEYS)
  tier!: string;
}

/** Founder issues a platform invoice to an agency (manual billing). */
export class IssueInvoiceDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number; // MAD, VAT-inclusive

  @IsOptional()
  @IsString()
  @MaxLength(60)
  periodStart?: string; // ISO date

  @IsOptional()
  @IsString()
  @MaxLength(60)
  periodEnd?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
