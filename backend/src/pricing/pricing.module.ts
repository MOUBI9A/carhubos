import { Global, Module } from '@nestjs/common';
import { PricingController } from './pricing.controller';
import { PricingService } from './pricing.service';
import { RateRulesService } from './rate-rules.service';

// @Global so BookingsService can inject PricingService without editing its
// module imports — same pattern as TrustModule/AuditLogsModule. PrismaModule
// and AuditLogsModule are likewise @Global, so no imports are needed here.
@Global()
@Module({
  controllers: [PricingController],
  providers: [PricingService, RateRulesService],
  exports: [PricingService, RateRulesService],
})
export class PricingModule {}
