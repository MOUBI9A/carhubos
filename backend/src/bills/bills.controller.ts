import { Body, Controller, Get, HttpCode, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { BillsService } from './bills.service';

class MakeBillDto {
  @IsString() @IsNotEmpty() @MaxLength(60) bookingId!: string;
  @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @IsOptional() @IsString() @MaxLength(240) address?: string;
  @IsOptional() @IsString() @Matches(/^[\d\s]{0,20}$/) ice?: string;
  /** The price changed: take the old invoice back and make a new one. */
  @IsOptional() @IsBoolean() replace?: boolean;
}
class MonthDto {
  @IsOptional() @Matches(/^20\d\d-(0[1-9]|1[0-2])$/) month?: string;
}
type Me = { id: string; agencyId: string };

const paper = (res: Response, { name, pdf }: { name: string; pdf: Buffer }, how: 'attachment' | 'inline') => {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `${how}; filename="${name}.pdf"`, 'Content-Length': pdf.length, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  res.end(pdf);
};

@Controller('bills')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class BillsController {
  constructor(private readonly bills: BillsService) {}

  @Get()
  @RequireCapabilities('finance.view')
  month(@CurrentUser() me: Me, @Query() query: MonthDto) {
    return this.bills.month(me.agencyId, query.month);
  }

  @Get('booking/:bookingId')
  @RequireCapabilities('payment.record')
  ofBooking(@CurrentUser() me: Me, @Param('bookingId') bookingId: string) {
    return this.bills.ofBooking(me.agencyId, bookingId);
  }

  @Post()
  @RequireCapabilities('payment.record')
  make(@CurrentUser() me: Me, @Body() dto: MakeBillDto) {
    return this.bills.make(me.agencyId, me.id, dto.bookingId, dto, dto.replace);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequireCapabilities('payment.verify')
  cancel(@CurrentUser() me: Me, @Param('id') id: string) {
    return this.bills.cancel(me.agencyId, me.id, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':id/send')
  @HttpCode(200)
  @RequireCapabilities('payment.record')
  send(@CurrentUser() me: Me, @Param('id') id: string) {
    return this.bills.send(me.agencyId, id);
  }

  @Get(':id/pdf')
  @RequireCapabilities('payment.record')
  async pdf(@CurrentUser() me: Me, @Param('id') id: string, @Res() res: Response) {
    paper(res, await this.bills.paper(me.agencyId, id), 'attachment');
  }
}

/** The long random link is the key; the client sees the paper and nothing else. */
@Controller('public/bills')
export class PublicBillsController {
  constructor(private readonly bills: BillsService) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get(':token')
  async open(@Param('token') token: string, @Res() res: Response) {
    paper(res, await this.bills.paperByLink(token), 'inline');
  }
}
