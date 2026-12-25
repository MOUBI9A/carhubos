import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class VerifyWorkOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  verificationNotes?: string;

  /** No warning light is on any more. */
  @IsBoolean()
  dtcCleared: boolean;
}
