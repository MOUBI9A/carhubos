import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class BlacklistCustomerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  reason: string;
}
