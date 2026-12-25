import { IsDateString, IsIn, IsNotEmpty, IsOptional, IsUUID, Matches } from 'class-validator';

/** A renter's online booking request. Price, client and deposit are set by the server. */
export class RequestBookingDto {
  @IsUUID(undefined, { message: 'A valid vehicle must be selected' })
  carId: string;

  @IsDateString({}, { message: 'startDate must be a valid ISO date' })
  @IsNotEmpty()
  startDate: string;

  @IsDateString({}, { message: 'endDate must be a valid ISO date' })
  @IsNotEmpty()
  endDate: string;

  /** For the first rental with an agency: it calls this number to confirm. */
  @IsOptional()
  @Matches(/^\+?[\d\s().-]{8,24}$/, { message: 'Write a phone number the agency can call.' })
  phone?: string;

  @IsOptional()
  @IsIn(['fr', 'ar', 'en'])
  locale?: string;
}
