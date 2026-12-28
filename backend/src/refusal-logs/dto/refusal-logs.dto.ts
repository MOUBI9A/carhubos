import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

// requestedCarType/status are stored as String on the schema — DTO-constrained
// per CLAUDE.md §5.6. These are the kinds of the waiting list form; ANY = "any car".
export const REFUSAL_CAR_TYPES = ['ANY', 'ECONOMY', 'COMPACT', 'SUV', 'VAN', 'LUXURY'] as const;
export const REFUSAL_STATUSES = ['WAITING', 'RECOVERED', 'LOST'] as const;

export class CreateRefusalLogDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  customerName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  customerPhone: string;

  @IsString()
  @IsIn([...REFUSAL_CAR_TYPES], {
    message: `requestedCarType must be one of ${REFUSAL_CAR_TYPES.join(', ')}`,
  })
  requestedCarType: string;

  @IsDateString({}, { message: 'requestedStartDate must be a valid ISO date' })
  requestedStartDate: string;

  @IsDateString({}, { message: 'requestedEndDate must be a valid ISO date' })
  requestedEndDate: string;

  // Money = Decimal(12,2) on the schema. DTO takes a JS number (the global
  // DecimalToNumberInterceptor also emits numbers); Prisma converts it to a
  // Decimal on write — no manual arithmetic on it here, so no Decimal-API
  // conversion is needed (unlike accidents' estimatedCost, this value is never
  // recomputed). Left out, the server counts it: the cheapest car that fits, for these days.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  potentialRevenue?: number;

  // Optional on create — schema defaults to WAITING. Accepting it lets a
  // future bulk-import mark a log already-resolved, but it must still be a
  // real status.
  @IsOptional()
  @IsString()
  @IsIn([...REFUSAL_STATUSES], {
    message: `status must be one of ${REFUSAL_STATUSES.join(', ')}`,
  })
  status?: string;
}

export class UpdateRefusalStatusDto {
  @IsString()
  @IsIn([...REFUSAL_STATUSES], {
    message: `status must be one of ${REFUSAL_STATUSES.join(', ')}`,
  })
  status: string;
}
