import { IsDateString, IsNotEmpty, IsUUID } from 'class-validator';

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
}
