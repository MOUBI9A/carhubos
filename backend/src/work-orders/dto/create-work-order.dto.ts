import { PartialType } from '@nestjs/mapped-types';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class WorkOrderItemDto {
  /** The number on the box; most agencies do not write it. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  partNumber?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsNumber()
  @Min(1)
  quantity: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;
}

export class CreateWorkOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  vehicleId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  fleetCarId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  sessionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  assignedTechnicianId?: string;

  @IsOptional()
  @IsEnum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  description: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  customerNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  internalNotes?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  laborHours?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  laborRate?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => WorkOrderItemDto)
  parts?: WorkOrderItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(60)
  scheduledAt?: string;
}

/** What can still be changed while the repair is open. */
export class UpdateWorkOrderDto extends PartialType(CreateWorkOrderDto) {}
