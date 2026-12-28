import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** What a client writes about themselves. Everything except the phone may stay empty. */
export class ClientProfileDto {
  @Matches(/^\+?[\d\s().-]{8,24}$/, { message: 'Write a phone number the agency can call.' })
  phone!: string;

  @IsOptional() @IsIn(['CIN', 'PASSPORT']) identityType?: string;
  @IsOptional() @Matches(/^[A-Za-z0-9 -]{0,30}$/, { message: 'Write only the letters and numbers of the card.' }) identityNumber?: string;
  @IsOptional() @IsString() @MaxLength(30) licenceNumber?: string;
  @IsOptional() @Matches(/^$|^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, { message: 'Write the date of birth like 1990-04-23.' }) birthDate?: string;
}
