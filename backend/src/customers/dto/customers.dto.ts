import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PartialType } from '@nestjs/mapped-types';

// Pseudo-enum value sets (schema stores these as String). Constrained here so an
// invalid value can't be written through the API — matches the schema comments,
// the seed, and the frontend pickers.
export const CUSTOMER_STATUSES = ['ACTIVE', 'BLACKLISTED'] as const;
export const IDENTITY_TYPES = ['CIN', 'PASSPORT'] as const;

export class CreateCustomerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  firstName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  lastName: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  phone: string;

  @IsString()
  @IsNotEmpty()
  @IsIn([...IDENTITY_TYPES], { message: `identityType must be one of ${IDENTITY_TYPES.join(', ')}` })
  identityType: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  identityNumber: string;

  @IsString()
  @IsOptional()
  @MaxLength(80)
  nationality?: string;

  @IsString()
  @MaxLength(40)
  @IsOptional()
  licenceNumber?: string | null;

  @IsString()
  @MaxLength(200)
  @IsOptional()
  address?: string | null;

  /** "1990-04-23", for the birthday wish. */
  @Matches(/^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, { message: 'Write the date of birth like 1990-04-23.' })
  @IsOptional()
  birthDate?: string | null;
}

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {
  @IsString()
  @IsOptional()
  @IsIn([...CUSTOMER_STATUSES], { message: `status must be one of ${CUSTOMER_STATUSES.join(', ')}` })
  status?: string;
}

/**
 * Optional pagination/search for GET /customers.
 * When page & limit are both absent the endpoint keeps returning a bare
 * array (backward compatible); when present it returns
 * { items, total, page, limit }.
 */
export class ListCustomersQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  @IsOptional()
  limit?: number;

  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  @IsIn([...CUSTOMER_STATUSES])
  @IsOptional()
  status?: string;
}

/** One line of an Excel file. The ID number can come later, when the client takes a car. */
export class ImportCustomerRow {
  @IsString() @IsNotEmpty() @MaxLength(80) firstName: string;
  @IsString() @IsNotEmpty() @MaxLength(80) lastName: string;
  @Matches(/^\+?[\d\s().-]{8,30}$/) phone: string;
  @IsOptional() @IsEmail() @MaxLength(160) email?: string;
  @IsOptional() @IsIn([...IDENTITY_TYPES]) identityType?: string;
  @IsOptional() @IsString() @MaxLength(40) identityNumber?: string;
  @IsOptional() @IsString() @MaxLength(40) licenceNumber?: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
}

export class ImportCustomersDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ImportCustomerRow)
  rows: ImportCustomerRow[];
}
