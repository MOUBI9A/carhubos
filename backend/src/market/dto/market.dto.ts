import { Type } from 'class-transformer';
import { OFFERED } from '../../prices/price-rules';
import type { ExtraKind } from '../../prices/price-rules';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CATEGORIES } from '../category';

/** An empty value in the address ("?city=") means "no filter". */
const Given = (key: string) => ValidateIf((o: Record<string, unknown>) => o[key] !== undefined && o[key] !== '');

export class MarketQueryDto {
  @Given('city') @IsString() @MaxLength(60) city?: string;
  /** Wrong or old days are replaced by the next days, so a shared link never breaks. */
  @IsOptional() @IsString() @MaxLength(20) from?: string;
  @IsOptional() @IsString() @MaxLength(20) to?: string;
  @Given('type') @IsIn([...CATEGORIES]) type?: string;
  @Given('gearbox') @IsIn(['MANUAL', 'AUTOMATIC']) gearbox?: string;
  @Given('fuel') @IsIn(['DIESEL', 'PETROL', 'HYBRID', 'ELECTRIC']) fuel?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) maxPrice?: number;
  @Given('sort') @IsIn(['price', 'price-high', 'new']) sort?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) page?: number;
}

export class StayQueryDto {
  @IsOptional() @IsString() @MaxLength(20) from?: string;
  @IsOptional() @IsString() @MaxLength(20) to?: string;
}

/** No car is free: "tell me when there is one". */
export class WaitForCarDto {
  @IsString() @MaxLength(20) from!: string;
  @IsString() @MaxLength(20) to!: string;
  @Given('type') @IsIn([...CATEGORIES]) type?: string;
  @IsString() @IsNotEmpty() @MaxLength(80) name!: string;
  @IsString() @Matches(/^\+?[\d\s().-]{8,24}$/, { message: 'Write a phone number the agency can call.' }) phone!: string;
  /** People never see this field; programs that fill every field do. */
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}

export class AskForCarDto {
  @IsUUID() carId!: string;
  @IsString() @MaxLength(20) from!: string;
  @IsString() @MaxLength(20) to!: string;

  @IsString() @IsNotEmpty() @MaxLength(80) name!: string;
  @IsString() @Matches(/^\+?[\d\s().-]{8,24}$/, { message: 'Write a phone number the agency can call.' }) phone!: string;
  @Given('email') @IsEmail() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(500) message?: string;
  /** Where and at what hour the visitor wants the car: "Mohammed V airport", "10:30". */
  @IsOptional() @IsString() @MaxLength(120) place?: string;
  @IsOptional() @IsString() @Matches(/^$|^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Write the hour like 14:30.' }) time?: string;

  /** Child seat, second driver… from the price list of the agency. */
  @IsOptional() @IsArray() @ArrayMaxSize(OFFERED.length) @IsIn(OFFERED, { each: true }) extras?: ExtraKind[];

  @IsOptional() @IsIn(['fr', 'ar', 'en']) locale?: string;
  @IsOptional() @IsIn(['SITE', 'MARKET']) source?: string;
  /** People never see this field; programs that fill every field do. */
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}
