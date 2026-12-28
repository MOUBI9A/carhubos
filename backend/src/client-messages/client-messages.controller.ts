import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsString, MaxLength } from 'class-validator';
import { CareService } from '../care/care.service';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { ClientMessagesService } from './client-messages.service';
import { KINDS, type MessageKind } from './texts';

class MarkDto {
  @IsString() @MaxLength(60) bookingId: string;
  @IsIn(KINDS) kind: MessageKind;
  @IsBoolean() sent: boolean;
}

/** "Messages for clients": the WhatsApp messages of today, ready to send by hand. Nothing leaves from the server. */
@Controller('client-messages')
@UseGuards(AuthGuard, CapabilitiesGuard)
@RequireCapabilities('booking.manage')
export class ClientMessagesController {
  constructor(
    private readonly messages: ClientMessagesService,
    private readonly care: CareService,
  ) {}

  @Get()
  async today(@CurrentUser() user: { agencyId: string }) {
    const [rentals, care] = await Promise.all([this.messages.today(user.agencyId), this.care.waiting(user.agencyId)]);
    return [...rentals, ...care];
  }

  @Get('count')
  async count(@CurrentUser() user: { agencyId: string }) {
    const [{ count }, care] = await Promise.all([this.messages.count(user.agencyId), this.care.waiting(user.agencyId)]);
    return { count: count + care.filter((m) => !m.sentAt).length };
  }

  @HttpCode(200)
  @Post('mark')
  mark(@CurrentUser() user: { id: string; agencyId: string }, @Body() dto: MarkDto) {
    return this.messages.mark(user.agencyId, user.id, dto.bookingId, dto.kind, dto.sent);
  }
}
