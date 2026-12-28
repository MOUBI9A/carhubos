import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** "14:30", or nothing. */
export const HOUR = /^$|^([01]\d|2[0-3]):[0-5]\d$/;
const hour = { message: 'Write the hour like 14:30.' };

/** Where and at what hour the car is given and taken back, and a word for the team. */
export class HandoverDto {
  /** Empty = at the agency. */
  @IsOptional() @IsString() @MaxLength(120) givePlace?: string;
  @IsOptional() @IsString() @Matches(HOUR, hour) giveTime?: string;
  @IsOptional() @IsString() @MaxLength(120) backPlace?: string;
  @IsOptional() @IsString() @Matches(HOUR, hour) backTime?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

const FIELDS = ['givePlace', 'giveTime', 'backPlace', 'backTime', 'note'] as const;
export type Handover = Partial<Record<(typeof FIELDS)[number], string | null>>;

/** Only what was sent, tidy; an empty text empties the field. */
export function handoverData(dto: Partial<HandoverDto>): Handover {
  const data: Handover = {};
  for (const field of FIELDS) {
    const value = dto[field];
    if (value === undefined) continue;
    data[field] = String(value).replace(/\s+/g, ' ').trim() || null;
  }
  return data;
}

/** "14:30, Mohammed V airport" for a list or a calendar; empty when nothing was written. */
export const whereAndWhen = (time?: string | null, place?: string | null) => [time, place].filter(Boolean).join(', ');
