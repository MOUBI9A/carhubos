import { Module } from '@nestjs/common';
import { CalendarFeedController, CalendarLinkController } from './calendar.controller';
import { CalendarService } from './calendar.service';

@Module({ providers: [CalendarService], controllers: [CalendarLinkController, CalendarFeedController] })
export class CalendarModule {}
