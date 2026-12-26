import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { IDENTITY_TYPES } from './customers.dto';

const DAY = /^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export class OldRentalDto {
  @IsString() @IsNotEmpty() @MaxLength(80) car: string;
  @Matches(DAY, { message: 'Write the day the car left.' }) from: string;
  @IsOptional() @Matches(DAY) to?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(10_000_000) price?: number;
  @IsOptional() @IsString() @MaxLength(40) contractNumber?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

/** One line of an Excel file: who, which car, which days. */
export class ImportOldRentalRow extends OldRentalDto {
  @IsString() @IsNotEmpty() @MaxLength(80) firstName: string;
  @IsString() @IsNotEmpty() @MaxLength(80) lastName: string;
  @IsOptional() @Matches(/^\+?[\d\s().-]{8,30}$/) phone?: string;
  @IsOptional() @IsEmail() @MaxLength(160) email?: string;
  @IsOptional() @IsIn([...IDENTITY_TYPES]) identityType?: string;
  @IsOptional() @IsString() @MaxLength(40) identityNumber?: string;
  @IsOptional() @IsString() @MaxLength(40) licenceNumber?: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
}

export class ListOldRentalsDto {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000) page?: number;
}

export class ImportOldRentalsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ImportOldRentalRow)
  rows: ImportOldRentalRow[];
}
