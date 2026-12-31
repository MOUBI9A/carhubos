import {
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Post,
  Body,
  UseGuards,
} from '@nestjs/common';
import { AgenciesService } from './agencies.service';
import { AuthGuard } from '../auth/auth.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AllowIncompleteOnboarding } from '../common/decorators/allow-incomplete-onboarding.decorator';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsEmail, IsUrl, Max, MaxLength, Min, ValidateIf } from 'class-validator';

class UpdateAgencyDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  businessPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  website?: string;

  /** Language of the automatic emails. */
  @IsOptional()
  @IsIn(['fr', 'ar', 'en'])
  emailLanguage?: string;

  /** The website where this agency renews its car insurance; empty removes it. */
  @IsOptional()
  @ValidateIf((o: UpdateAgencyDto) => o.insuranceUrl !== '')
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(300)
  insuranceUrl?: string;

  /** Email the client two days before the car comes back. */
  @IsOptional()
  @IsBoolean()
  remindClients?: boolean;

  /** ICE or patent number, printed on the contract. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxId?: string;

  /** The rules printed on the contract, one per line; empty = the standard rules. */
  @IsOptional()
  @IsString()
  @MaxLength(6000)
  contractTerms?: string;

  /** The VAT inside the prices; 0 = this agency charges none. */
  @IsOptional()
  @IsIn([0, 10, 14, 20])
  vatRate?: number;

  /** RC, IF, patente…: printed at the foot of every invoice. */
  @IsOptional()
  @IsString()
  @MaxLength(400)
  billLine?: string;

  /** The first invoice number, for an agency that already made some elsewhere. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99999)
  billStart?: number;
}

/** Clients and the CarHub team belong to no agency. */
function ofAgency(user: { agencyId?: string | null }): string {
  if (!user.agencyId) throw new ForbiddenException('You are not in an agency.');
  return user.agencyId;
}

/**
 * `updateMyAgency` mutates agency-wide config (name/contactEmail/phone/
 * address/website) — same class of change as webhooks/automations, both
 * gated `settings.manage` (OWNER-only). Was previously reachable by any
 * authenticated agency member with no capability check at all. Reads stay
 * open to any authenticated staff (CapabilitiesGuard no-ops without
 * `@RequireCapabilities`, matching the pattern already used elsewhere).
 */
@AllowIncompleteOnboarding()
@UseGuards(AuthGuard, CapabilitiesGuard)
@Controller('agencies')
export class AgenciesController {
  constructor(private agenciesService: AgenciesService) {}

  @Get('me')
  getMyAgency(@CurrentUser() user: any) {
    return this.agenciesService.getMyAgency(ofAgency(user));
  }

  @Patch('me')
  @RequireCapabilities('settings.manage')
  updateMyAgency(@CurrentUser() user: any, @Body() dto: UpdateAgencyDto) {
    return this.agenciesService.updateMyAgency(user.agencyId, dto);
  }

  /** The guide of the first week, on the home page of a new agency. */
  @Get('first-steps')
  firstSteps(@CurrentUser() user: any) {
    return this.agenciesService.firstSteps(ofAgency(user));
  }

  @Post('first-steps/close')
  @RequireCapabilities('settings.manage')
  closeGuide(@CurrentUser() user: any) {
    return this.agenciesService.closeGuide(ofAgency(user));
  }

  @Get('me/stats')
  getStats(@CurrentUser() user: any) {
    return this.agenciesService.getStats(ofAgency(user));
  }
}
