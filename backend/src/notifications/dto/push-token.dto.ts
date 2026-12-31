import { IsNotEmpty, IsString, IsIn, IsOptional, MaxLength } from 'class-validator';

export class RegisterPushTokenDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  token: string;

  @IsString()
  @IsIn(['IOS', 'ANDROID', 'WEB'])
  platform: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  deviceId?: string;
}
