import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export const FINE_KINDS = ['SPEED', 'PARKING', 'RED_LIGHT', 'OTHER'] as const;
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export class WhoQueryDto {
  @IsUUID() carId!: string;
  @Matches(LOCAL, { message: 'Write the day and the hour of the fine.' }) at!: string;
}

export class CreateFineDto extends WhoQueryDto {
  @IsIn(FINE_KINDS) kind!: (typeof FINE_KINDS)[number];
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(1_000_000) amount!: number;
  @IsOptional() @IsString() @MaxLength(120) place?: string;
  @IsOptional() @IsString() @MaxLength(60) number?: string;
  /** Who had the car, when several clients had it on the same day. */
  @IsOptional() @IsUUID() bookingId?: string;
}

export class UpdateFineDto {
  @IsOptional() @IsIn(['NEW', 'DONE']) status?: 'NEW' | 'DONE';
  @IsOptional() @ValidateIf((o: UpdateFineDto) => o.bookingId !== null) @IsUUID() bookingId?: string | null;
}
