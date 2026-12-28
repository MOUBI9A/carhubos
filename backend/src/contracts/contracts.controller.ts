import { Body, Controller, Get, Header, Param, Patch, Post, Res, UseGuards } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { MAX_SIGNATURE } from './contract-html';
import { ContractsService } from './contracts.service';
import { WhoDrivesDto } from './who-drives.dto';

class SignContractDto {
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_SIGNATURE)
  signatureData!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;
}

class SignByLinkDto extends SignContractDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  declare name: string;

  /** The box "I want wishes and offers from this agency". It is empty at first. */
  @IsOptional()
  @IsBoolean()
  offers?: boolean;
}

export function sendPdf(res: Response, pdf: Buffer, name: string) {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename=${name}.pdf`, 'Content-Length': pdf.length, 'Cache-Control': 'no-store' });
  res.end(pdf);
}

@Controller('contracts')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  /** The contract of a booking, ready to sign, with the private link for the client. */
  @Post('generate/:bookingId')
  @RequireCapabilities('contract.manage')
  open(@CurrentUser() user: { agencyId: string }, @Param('bookingId') bookingId: string) {
    return this.contracts.open(user.agencyId, bookingId);
  }

  @Patch('booking/:bookingId/who-drives')
  @RequireCapabilities('contract.manage')
  whoDrives(@CurrentUser() user: { agencyId: string }, @Param('bookingId') bookingId: string, @Body() dto: WhoDrivesDto) {
    return this.contracts.whoDrives(user.agencyId, bookingId, dto);
  }

  /** The rules CarHub prints when the agency did not write its own. */
  @Get('standard-rules')
  @RequireCapabilities('contract.manage')
  standardRules(@CurrentUser() user: { agencyId: string }) {
    return this.contracts.standardRules(user.agencyId);
  }

  @Get(':id')
  @RequireCapabilities('contract.manage')
  findOne(@CurrentUser() user: { agencyId: string }, @Param('id') id: string) {
    return this.contracts.findOne(user.agencyId, id);
  }

  @Patch(':id/sign')
  @RequireCapabilities('contract.sign')
  sign(@CurrentUser() user: { id: string; agencyId: string }, @Param('id') id: string, @Body() dto: SignContractDto) {
    return this.contracts.sign(user.agencyId, id, dto.signatureData, user.id, dto.name);
  }
}

/** The page the client opens from WhatsApp. The long random link is the key. */
@Controller('public/contracts')
export class PublicContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  read(@Param('token') token: string) {
    return this.contracts.byLink(token);
  }

  @Post(':token/sign')
  sign(@Param('token') token: string, @Body() dto: SignByLinkDto) {
    return this.contracts.signByLink(token, dto.signatureData, dto.name, dto.offers);
  }

  @Get(':token/pdf')
  async pdf(@Param('token') token: string, @Res() res: Response) {
    sendPdf(res, await this.contracts.pdfByLink(token), 'contract');
  }
}
