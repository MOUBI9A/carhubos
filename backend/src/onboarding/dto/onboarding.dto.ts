import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  Max,
  ValidateNested,
  IsArray,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CreateCarDto } from '../../cars/dto/cars.dto';

export class UpdateAgencyProfileStepDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  taxId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  businessPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  contactEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  website?: string;
}

export class UpdateRentalSettingsStepDto {
  @IsOptional()
  @IsString()
  @MaxLength(10)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  timezone?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  defaultDeposit?: number;
}

export class SaveOnboardingStepDto {
  @IsInt()
  @Min(1)
  @Max(5)
  step: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateAgencyProfileStepDto)
  agencyProfile?: UpdateAgencyProfileStepDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateRentalSettingsStepDto)
  rentalSettings?: UpdateRentalSettingsStepDto;
}

export class BulkImportCarsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCarDto)
  cars: CreateCarDto[];
}
