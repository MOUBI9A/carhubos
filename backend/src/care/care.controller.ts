import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { BenefitsService } from './benefits.service';
import { CareService } from './care.service';
import { CampaignDto, CareSettingsDto, GiftDto, GroupDto, NoteDto, OffersAnswerDto, OffersKeyDto, SentDto, YesNoDto } from './dto/care.dto';

interface Member {
  id: string;
  agencyId: string;
}

@Controller('care')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class CareController {
  constructor(
    private readonly care: CareService,
    private readonly benefits: BenefitsService,
  ) {}

  @Get()
  @RequireCapabilities('customer.view')
  overview(@CurrentUser() user: Member) {
    return this.care.overview(user.agencyId);
  }

  @Put('settings')
  @RequireCapabilities('settings.manage')
  save(@CurrentUser() user: Member, @Body() dto: CareSettingsDto) {
    return this.care.save(user.agencyId, dto, user.id);
  }

  @HttpCode(200)
  @Post('waiting/:id')
  @RequireCapabilities('booking.manage')
  mark(@CurrentUser() user: Member, @Param('id') id: string, @Body() dto: SentDto) {
    return this.care.mark(user.agencyId, id, dto.sent, user.id);
  }

  /** What this client pays less on the next rental. */
  @Get('benefits/:customerId')
  @RequireCapabilities('booking.view')
  benefit(@CurrentUser() user: Member, @Param('customerId') customerId: string) {
    return this.benefits.of(user.agencyId, customerId);
  }

  @Get('clients/:id')
  @RequireCapabilities('customer.view')
  client(@CurrentUser() user: Member, @Param('id') id: string) {
    return this.care.client(user.agencyId, id);
  }

  @Post('clients/:id/notes')
  @RequireCapabilities('customer.manage')
  note(@CurrentUser() user: Member, @Param('id') id: string, @Body() dto: NoteDto) {
    return this.care.note(user.agencyId, id, dto, user.id);
  }

  @Delete('notes/:id')
  @RequireCapabilities('customer.manage')
  removeNote(@CurrentUser() user: Member, @Param('id') id: string) {
    return this.care.removeNote(user.agencyId, id);
  }

  @Put('clients/:id/offers')
  @RequireCapabilities('customer.manage')
  desk(@CurrentUser() user: Member, @Param('id') id: string, @Body() dto: YesNoDto) {
    return this.care.desk(user.agencyId, id, dto.ok);
  }

  /** A gift is money the agency gives away: the same right as a special price. */
  @Post('clients/:id/gifts')
  @RequireCapabilities('payment.verify')
  give(@CurrentUser() user: Member, @Param('id') id: string, @Body() dto: GiftDto) {
    return this.care.give(user.agencyId, id, dto.percent, dto.days, user.id);
  }

  @Delete('clients/:id/gifts')
  @RequireCapabilities('payment.verify')
  takeBack(@CurrentUser() user: Member, @Param('id') id: string) {
    return this.care.takeBack(user.agencyId, id);
  }

  @Get('reach')
  @RequireCapabilities('settings.manage')
  reach(@CurrentUser() user: Member, @Query() query: GroupDto) {
    return this.care.reach(user.agencyId, query.group);
  }

  @Post('offers')
  @RequireCapabilities('settings.manage')
  offer(@CurrentUser() user: Member, @Body() dto: CampaignDto) {
    return this.care.offer(user.agencyId, dto, user.id);
  }

  @HttpCode(200)
  @Post('offers/:id/stop')
  @RequireCapabilities('settings.manage')
  stop(@CurrentUser() user: Member, @Param('id') id: string) {
    return this.care.stop(user.agencyId, id);
  }
}

/** The link under every wish and offer. No account is needed to say no. */
@Controller('public/offers')
@Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 20), ttl: 60000 } })
export class OffersLinkController {
  constructor(private readonly care: CareService) {}

  @HttpCode(200)
  @Post()
  async open(@Body() dto: OffersKeyDto) {
    const { id: _id, ...page } = await this.care.openLink(dto.key);
    return page;
  }

  @HttpCode(200)
  @Post('answer')
  answer(@Body() dto: OffersAnswerDto) {
    return this.care.answerLink(dto.key, dto.ok);
  }
}
