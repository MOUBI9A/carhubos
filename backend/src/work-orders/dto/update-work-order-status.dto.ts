import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateWorkOrderStatusDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  status: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}
