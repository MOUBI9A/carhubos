import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

const MONTH_DAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

class SeasonDto {
  @IsString() @MaxLength(40) name!: string;
  @Matches(MONTH_DAY) from!: string;
  @Matches(MONTH_DAY) to!: string;
  @IsInt() @Min(-90) @Max(300) up!: number;
}

class ExtraPriceDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100_000) price!: number;
  @IsIn(['DAY', 'ONCE']) per!: 'DAY' | 'ONCE';
}

class ExtraPricesDto {
  @IsOptional() @ValidateNested() @Type(() => ExtraPriceDto) CHILD_SEAT?: ExtraPriceDto;
  @IsOptional() @ValidateNested() @Type(() => ExtraPriceDto) SECOND_DRIVER?: ExtraPriceDto;
  @IsOptional() @ValidateNested() @Type(() => ExtraPriceDto) AIRPORT?: ExtraPriceDto;
  @IsOptional() @ValidateNested() @Type(() => ExtraPriceDto) DELIVERY?: ExtraPriceDto;
}

export class UpdatePricesDto {
  @IsOptional() @IsInt() @Min(0) @Max(90) weekOff?: number;
  @IsOptional() @IsInt() @Min(0) @Max(90) monthOff?: number;
  @IsOptional() @IsInt() @Min(0) @Max(300) weekendUp?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(8) @ValidateNested({ each: true }) @Type(() => SeasonDto) seasons?: SeasonDto[];
  @IsOptional() @IsInt() @Min(0) @Max(5000) kmPerDay?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1000) kmPrice?: number;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => ExtraPricesDto) extras?: ExtraPricesDto;
}
