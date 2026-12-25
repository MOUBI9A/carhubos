import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { MarketController } from './market.controller';
import { MarketService } from './market.service';
import { RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';
import { WebsiteController } from './website.controller';
import { WebsiteService } from './website.service';

@Module({
  imports: [BookingsModule],
  controllers: [MarketController, RequestsController, WebsiteController],
  providers: [MarketService, RequestsService, WebsiteService],
})
export class MarketModule {}
