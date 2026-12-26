import { Controller, Delete, ForbiddenException, Get, Header, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { CalendarService } from './calendar.service';

function ofAgency(user: { agencyId?: string | null }): string {
  if (!user.agencyId) throw new ForbiddenException('You are not in an agency.');
  return user.agencyId;
}

/** The person who runs the agency turns the calendar link on and off. */
@UseGuards(AuthGuard, CapabilitiesGuard)
@RequireCapabilities('settings.manage')
@Controller('agencies/calendar-link')
export class CalendarLinkController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  link(@CurrentUser() user: { agencyId?: string | null }) {
    return this.calendar.link(ofAgency(user));
  }

  @Post()
  open(@CurrentUser() user: { agencyId?: string | null }) {
    return this.calendar.open(ofAgency(user));
  }

  @Delete()
  close(@CurrentUser() user: { agencyId?: string | null }) {
    return this.calendar.close(ofAgency(user));
  }
}

/** What the calendar app of a phone reads. No login: the long secret in the address is the key. */
@Controller('public/calendar')
export class CalendarFeedController {
  constructor(private readonly calendar: CalendarService) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get(':file')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'private, max-age=900')
  @Header('X-Robots-Tag', 'noindex')
  feed(@Param('file') file: string) {
    if (!file.endsWith('.ics')) throw new NotFoundException();
    return this.calendar.feed(file.slice(0, -4));
  }
}
