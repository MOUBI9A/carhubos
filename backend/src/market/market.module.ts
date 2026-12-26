import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { MarketController } from './market.controller';
import { MarketService } from './market.service';
import { RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';
import { RefusalLogsModule } from '../refusal-logs/refusal-logs.module';
import { WaitingService } from './waiting.service';
import { WebsiteController } from './website.controller';
import { WebsiteService } from './website.service';

@Module({
  imports: [BookingsModule, ReviewsModule, RefusalLogsModule],
  controllers: [MarketController, RequestsController, WebsiteController],
  providers: [MarketService, RequestsService, WaitingService, WebsiteService],
  exports: [RequestsService],
})
export class MarketModule {}
