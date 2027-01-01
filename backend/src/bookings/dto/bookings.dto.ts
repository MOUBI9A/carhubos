import { Type } from 'class-transformer';
import { EXTRA_KINDS, OFFERED } from '../../prices/price-rules';
import type { ExtraKind } from '../../prices/price-rules';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { HOUR } from './handover.dto';
import { PartialType } from '@nestjs/mapped-types';

export const BOOKING_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'ACTIVE',
  'OVERDUE',
  'COMPLETED',
  'CANCELLED',
] as const;
const SET_BY_HAND = BOOKING_STATUSES.filter((s) => s !== 'OVERDUE');

export const DEPOSIT_METHODS = ['CASH', 'TRANSFER', 'CHEQUE', 'CARD'] as const;

export class UpdateBookingStatusDto {
  @IsString()
  @IsNotEmpty()
  // Late is a fact: the clock writes it, never a person.
  @IsIn(SET_BY_HAND, {
    message: `status must be one of ${SET_BY_HAND.join(', ')}`,
  })
  status: string;

  /** At the desk: what the car shows when it leaves or comes back. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2_000_000)
  km?: number;

  /** Fuel in eighths of the tank: 8 = full. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(8)
  fuel?: number;

  /** false: the kilometers over the limit are a present. */
  @IsOptional()
  @IsBoolean()
  chargeKm?: boolean;

  /** The car leaves: the agency has the deposit in the hand. */
  @IsOptional()
  @IsBoolean()
  depositReceived?: boolean;
}

export class AddExtraDto {
  @IsIn(EXTRA_KINDS)
  kind: ExtraKind;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(1_000_000)
  amount: number;
}

export class CreateBookingDto {
  @IsDateString({}, { message: 'startDate must be a valid ISO date' })
  @IsNotEmpty({ message: 'A start date is required' })
  startDate: string;

  @IsDateString({}, { message: 'endDate must be a valid ISO date' })
  @IsNotEmpty({ message: 'A return date is required' })
  endDate: string;

  @IsUUID(undefined, { message: 'A valid vehicle must be selected' })
  @IsNotEmpty({ message: 'A vehicle is required' })
  carId: string;

  @IsUUID(undefined, {
    message:
      'A registered customer is required. Select an existing customer or register the walk-in first.',
  })
  @IsNotEmpty({
    message:
      'A registered customer is required. Select an existing customer or register the walk-in first.',
  })
  customerId: string;

  @IsString()
  @IsOptional()
  @MaxLength(5000)
  notes?: string;

  // Manager override for a Trust Network hard-lock. When present, the booking
  // is allowed despite an active blacklist flag and the reason is audit-logged.
  @IsString()
  @IsOptional()
  @MaxLength(5000)
  overrideReason?: string;

  /** Security deposit captured at booking/contract time (MAD). Defaults to 0. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  depositAmount?: number;

  @IsOptional()
  @IsIn([...DEPOSIT_METHODS])
  depositMethod?: (typeof DEPOSIT_METHODS)[number];

  /** A price agreed with the client, in place of the normal one. For people who check the money. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(10_000_000)
  price?: number;

  /** Extras of the price list the client takes. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(OFFERED.length)
  @IsIn(OFFERED, { each: true })
  extras?: ExtraKind[];

  /** Where and at what hour the car is given and taken back (see handover.dto.ts). Empty place = at the agency. */
  @IsOptional() @IsString() @MaxLength(120) givePlace?: string;
  @IsOptional() @IsString() @Matches(HOUR, { message: 'Write the hour like 14:30.' }) giveTime?: string;
  @IsOptional() @IsString() @MaxLength(120) backPlace?: string;
  @IsOptional() @IsString() @Matches(HOUR, { message: 'Write the hour like 14:30.' }) backTime?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class UpdateBookingDto extends PartialType(CreateBookingDto) {
  @IsString()
  @IsOptional()
  @IsIn(BOOKING_STATUSES, { message: `status must be one of ${BOOKING_STATUSES.join(', ')}` })
  status?: string;
}
