import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export class OrderDto {
  @IsString()
  @MaxLength(20)
  planKey: string;

  @IsIn([1, 12])
  months: 1 | 12;
}

export class StopDto {
  @IsBoolean()
  stop: boolean;
}

export class OpenSalesDto {
  @IsBoolean()
  open: boolean;
}

export class RefuseDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

/** Written by the person who runs CarHub, shown to agencies that want to pay. */
export class BankDto {
  @IsOptional() @IsString() @MaxLength(120) bankHolder?: string;
  @IsOptional() @IsString() @MaxLength(80) bankName?: string;
  @IsOptional() @IsString() @MaxLength(40) bankRib?: string;
  @IsOptional() @IsString() @MaxLength(50) bankIban?: string;
  @IsOptional() @IsString() @MaxLength(20) bankSwift?: string;
  @IsOptional() @IsString() @MaxLength(120) companyName?: string;
  @IsOptional() @IsString() @MaxLength(200) companyAddress?: string;
  @IsOptional() @IsString() @MaxLength(40) companyIce?: string;
  @IsOptional() @IsString() @MaxLength(30) companyPhone?: string;
  @IsOptional() @IsInt() @IsIn([0, 20]) vatRate?: number;
  @IsOptional() @IsInt() @Min(0) @Max(90) trialDays?: number;
}

const limit = () => ValidateIf((_, value) => value !== null && value !== undefined);

/** null = no limit. */
export class PlanDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100_000) priceMonthly?: number;
  @limit() @IsInt() @Min(0) @Max(1_000_000) maxCars?: number | null;
  @limit() @IsInt() @Min(1) @Max(1_000_000) maxStaff?: number | null;
  @limit() @IsInt() @Min(0) @Max(1_000_000) maxBookingsPerMonth?: number | null;
  @limit() @IsInt() @Min(0) @Max(1_000_000) maxEmails?: number | null;
  @limit() @IsInt() @Min(0) @Max(1_000_000) maxWhatsapp?: number | null;
  @limit() @IsInt() @Min(0) @Max(1_000_000) maxAi?: number | null;
  @limit() @IsInt() @Min(0) @Max(10_000_000) maxStorageMb?: number | null;
}
