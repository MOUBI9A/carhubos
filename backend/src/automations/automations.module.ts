import { Module } from '@nestjs/common';
import { AutomationsService } from './automations.service';
import { AutomationEngine } from './automation-engine.service';
import { AutomationsController } from './automations.controller';
import { DemoService } from './demo.service';
import { CronController } from './cron.controller';
import { BillingModule } from '../billing/billing.module';
import { DomainsModule } from '../domains/domains.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule, BillingModule, DomainsModule, ReviewsModule],
  controllers: [AutomationsController, CronController],
  providers: [AutomationsService, AutomationEngine, DemoService],
  // Exported so request-path services (e.g. bookings for BOOKING_CREATED) can
  // inject the engine later — it depends only on Prisma, so no circular risk.
  exports: [AutomationEngine, AutomationsService],
})
export class AutomationsModule {}
