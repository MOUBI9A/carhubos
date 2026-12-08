import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ClaimInviteDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  token: string;
}
