import { IsBoolean, IsDateString } from 'class-validator';

export class AskExtensionDto {
  /** The new last day, for example 2026-12-31. */
  @IsDateString()
  newEndDate: string;
}

export class AnswerExtensionDto {
  @IsBoolean()
  accept: boolean;
}
