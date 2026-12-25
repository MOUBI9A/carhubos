import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PAYMENT_METHODS } from '../../payments/dto/payments.dto';

/** Only what changes is sent. */
export class ChangeBookingDto {
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsUUID()
  carId?: string;

  /** Price of the rental itself, without the extras. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(10_000_000)
  price?: number;

  /** The new price is lower than what the client paid: how the rest goes back. */
  @IsOptional()
  @IsIn([...PAYMENT_METHODS])
  giveBack?: (typeof PAYMENT_METHODS)[number];
}
