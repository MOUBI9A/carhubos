import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { KNOWN_DAYS, MAX_OFF, MONTH_DAY, type KnownDay } from '../rules';

class AutoDto {
  @IsOptional() @IsBoolean() CHECK_IN?: boolean;
  @IsOptional() @IsBoolean() BIRTHDAY?: boolean;
  @IsOptional() @IsBoolean() SPECIAL_DAY?: boolean;
  @IsOptional() @IsBoolean() COME_BACK?: boolean;
  @IsOptional() @IsBoolean() LEVEL?: boolean;
}
class LevelDto {
  @IsInt() @Min(1) @Max(500) rentals!: number;
  @IsInt() @Min(1) @Max(MAX_OFF) off!: number;
}
class OwnDayDto {
  @IsString() @IsNotEmpty() @MaxLength(60) name!: string;
  @Matches(MONTH_DAY) on!: string;
}

export class CareSettingsDto {
  @IsOptional() @ValidateNested() @Type(() => AutoDto) auto?: AutoDto;
  @IsOptional() @IsInt() @Min(0) @Max(MAX_OFF) birthdayOff?: number;
  @IsOptional() @IsInt() @Min(30) @Max(730) comeBackDays?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAX_OFF) comeBackOff?: number;
  @IsOptional() @IsInt() @Min(7) @Max(365) giftDays?: number;
  @IsOptional() @IsArray() @IsIn([...KNOWN_DAYS], { each: true }) days?: KnownDay[];
  @IsOptional() @IsArray() @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => OwnDayDto) ownDays?: OwnDayDto[];
  @IsOptional() @IsBoolean() loyalty?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(3) @ValidateNested({ each: true }) @Type(() => LevelDto) levels?: LevelDto[];
}

export class NoteDto {
  @IsIn(['NOTE', 'CALL']) kind!: 'NOTE' | 'CALL';
  @IsString() @IsNotEmpty() @MaxLength(1000) text!: string;
}
export class GiftDto {
  @IsInt() @Min(1) @Max(MAX_OFF) percent!: number;
  @IsInt() @Min(1) @Max(365) days!: number;
}
export class YesNoDto {
  @IsBoolean() ok!: boolean;
}
export class SentDto {
  @IsBoolean() sent!: boolean;
}
export class ClientYesNoDto extends YesNoDto {
  @IsString() @MaxLength(60) customerId!: string;
}
export class CampaignDto {
  @IsString() @IsNotEmpty() @MaxLength(400) text!: string;
  @IsInt() @Min(0) @Max(MAX_OFF) percent!: number;
  @IsInt() @Min(1) @Max(365) days!: number;
  @IsIn(['ALL', 'REGULAR', 'AWAY', 'NEW']) group!: string;
}
export class GroupDto {
  @IsIn(['ALL', 'REGULAR', 'AWAY', 'NEW']) group!: string;
}
export class OffersKeyDto {
  @IsString() @MaxLength(120) key!: string;
}
export class OffersAnswerDto extends OffersKeyDto {
  @IsBoolean() ok!: boolean;
}
