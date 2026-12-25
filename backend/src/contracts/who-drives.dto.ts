import { IsOptional, IsString, MaxLength } from 'class-validator';

export class WhoDrivesDto {
  @IsOptional() @IsString() @MaxLength(40) licenceNumber?: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
  @IsOptional() @IsString() @MaxLength(120) secondDriver?: string;
  @IsOptional() @IsString() @MaxLength(40) secondLicence?: string;
}
