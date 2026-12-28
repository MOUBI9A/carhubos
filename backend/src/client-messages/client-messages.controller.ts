import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsString, MaxLength } from 'class-validator';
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
  constructor(private readonly messages: ClientMessagesService) {}

  @Get()
  today(@CurrentUser() user: { agencyId: string }) {
    return this.messages.today(user.agencyId);
  }

  @Get('count')
  count(@CurrentUser() user: { agencyId: string }) {
    return this.messages.count(user.agencyId);
  }

  @HttpCode(200)
  @Post('mark')
  mark(@CurrentUser() user: { id: string; agencyId: string }, @Body() dto: MarkDto) {
    return this.messages.mark(user.agencyId, user.id, dto.bookingId, dto.kind, dto.sent);
  }
}
