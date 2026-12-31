import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** What is written on the contract before the client signs. */
export class WhoDrivesDto {
  @IsOptional() @IsString() @MaxLength(40) licenceNumber?: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
  @IsOptional() @IsString() @MaxLength(120) secondDriver?: string;
  @IsOptional() @IsString() @MaxLength(40) secondLicence?: string;
  /** What the car shows now; the desk can still change it when the car leaves. */
  @IsOptional() @IsInt() @Min(0) @Max(2_000_000) km?: number;
  @IsOptional() @IsInt() @Min(0) @Max(8) fuel?: number;
}
