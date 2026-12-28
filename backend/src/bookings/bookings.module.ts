import { Module } from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { BookingsController } from './bookings.controller';
import { ExtensionsService } from './extensions.service';
import { ExtrasService } from './extras.service';
import { ChangesService } from './changes.service';
import { ContractsModule } from '../contracts/contracts.module';
import { PricesModule } from '../prices/prices.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AutomationsModule } from '../automations/automations.module';

@Module({
  // AutomationsModule exports the Prisma-only AutomationEngine (no cycle:
  // AutomationsModule imports only NotificationsModule) so BOOKING_CREATED can
  // fire user automation rules.
  imports: [AnalyticsModule, AutomationsModule, PricesModule, ContractsModule],
  providers: [BookingsService, ExtensionsService, ExtrasService, ChangesService],
  controllers: [BookingsController],
  // The renter portal sends online requests through the same create() rules.
  exports: [BookingsService, ExtensionsService],
})
export class BookingsModule {}
