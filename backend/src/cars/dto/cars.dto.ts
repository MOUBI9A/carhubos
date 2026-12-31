import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Min,
  Max,
  ValidateNested,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CATEGORIES } from '../../market/category';
import { PartialType } from '@nestjs/mapped-types';

// Fleet lifecycle states (schema stores as String; matches the schema comment
// and the frontend CarStatus type). fuelType/gearbox are left free-form — no
// fixed value set is used anywhere, so constraining them would reject valid input.
export const CAR_STATUSES = [
  'AVAILABLE',
  'RENTED',
  'MAINTENANCE',
  'OUT_OF_SERVICE',
] as const;

export class CreateCarDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  brand: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  model: string;

  @IsInt()
  @Min(1900)
  @Max(new Date().getFullYear() + 1)
  year: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  licensePlate: string;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  imageUrl?: string;

  @IsNumber()
  @Min(0)
  pricePerDay: number;

  @IsString()
  @IsOptional()
  @MaxLength(40)
  fuelType?: string;

  @IsString()
  @IsOptional()
  @MaxLength(40)
  gearbox?: string;

  /** The kind of car people look for. Without it we guess it from the model. */
  @IsOptional()
  @IsIn([...CATEGORIES])
  category?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  seats?: number;

  /** What the car shows now, and at how many kilometers it goes to the workshop. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2_000_000)
  mileage?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2_000_000)
  nextServiceKm?: number;

  /** Shown on the agency's website and on the marketplace. */
  @IsOptional()
  @IsBoolean()
  onWebsite?: boolean;

  @IsString()
  @IsOptional()
  @IsIn([...CAR_STATUSES], { message: `status must be one of ${CAR_STATUSES.join(', ')}` })
  status?: string;
}

export class UpdateCarDto extends PartialType(CreateCarDto) {}

/** Cars from an Excel file. */
export class ImportCarsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateCarDto)
  rows: CreateCarDto[];
}

export class CarPhotoDto {
  @IsString()
  @IsNotEmpty()
  url: string;
}

/**
 * Optional pagination/search for GET /cars.
 * When page & limit are both absent the endpoint keeps returning a bare
 * array (backward compatible); when present it returns
 * { items, total, page, limit }.
 */
export class ListCarsQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  search?: string;
}
