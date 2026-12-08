import { Module } from '@nestjs/common';
import { VaultModule } from '../vault/vault.module';
import { GuardianService } from './guardian.service';
import { TwilioModule } from '../integrations/twilio/twilio.module';
import { GuardianPdfService } from './guardian-pdf.service';
import { GuardianCustomerPdfController, GuardianStaffPdfController } from './guardian-pdf.controller';
import { GuardianNotificationsService } from './guardian-notifications.service';
import { GuardianVideoScanService } from './guardian-video-scan.service';
import { GuardianNotificationsController } from './guardian-notifications.controller';
import {
  GuardianCustomerController,
  GuardianStaffController,
} from './guardian.controller';

@Module({
  imports: [VaultModule, TwilioModule],
  providers: [
    GuardianService,
    GuardianPdfService,
    GuardianNotificationsService,
    // Factory keeps the scanner's env-driven options out of DI resolution;
    // GuardianService also falls back to a default instance when manually
    // constructed (unit fixtures).
    {
      provide: GuardianVideoScanService,
      useFactory: () => new GuardianVideoScanService(),
    },
  ],
  controllers: [GuardianStaffController, GuardianCustomerController,
    GuardianStaffPdfController, GuardianCustomerPdfController, GuardianNotificationsController],
})
export class GuardianModule {}
