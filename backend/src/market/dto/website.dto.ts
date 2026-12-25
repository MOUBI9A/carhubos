import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SLUG_RULE } from '../slug';

export const SITE_COLORS = ['violet', 'blue', 'green', 'red', 'orange', 'black'] as const;
/** What an agency can offer. The words for people live in the website, in 3 languages. */
export const SERVICES = ['AIRPORT', 'HOTEL', 'OPEN_24H', 'ASSISTANCE', 'CHILD_SEAT', 'SECOND_DRIVER', 'NO_KM_LIMIT', 'INSURANCE', 'CARD', 'DRIVER'] as const;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Everything the owner can change on the website of the agency. */
export class UpdateWebsiteDto {
  @IsOptional() @IsBoolean() siteOn?: boolean;
  @IsOptional() @IsBoolean() marketOn?: boolean;

  @IsOptional()
  @Matches(SLUG_RULE, { message: 'Use 3 to 40 small letters, numbers and "-".' })
  slug?: string;

  @IsOptional() @IsString() @MaxLength(60) city?: string;
  @IsOptional() @IsString() @MaxLength(160) address?: string;
  @IsOptional() @IsString() @MaxLength(30) businessPhone?: string;
  @IsOptional() @IsString() @MaxLength(90) tagline?: string;
  @IsOptional() @IsString() @MaxLength(1200) about?: string;
  @IsOptional() @IsIn([...SITE_COLORS]) siteColor?: string;

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(7) @IsInt({ each: true }) @Min(1, { each: true }) @Max(7, { each: true }) openDays?: number[];
  @IsOptional() @Matches(TIME) openFrom?: string;
  @IsOptional() @Matches(TIME) openTo?: string;
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(SERVICES.length) @IsIn([...SERVICES], { each: true }) services?: string[];

  /** 0 means "we do not say". */
  @IsOptional() @IsInt() @Min(0) @Max(99) minAge?: number;
  @IsOptional() @IsInt() @Min(0) @Max(20) licenseYears?: number;

  @IsOptional() @IsString() @MaxLength(120) instagram?: string;
  @IsOptional() @IsString() @MaxLength(160) facebook?: string;
  @IsOptional() @IsString() @MaxLength(120) tiktok?: string;
}
