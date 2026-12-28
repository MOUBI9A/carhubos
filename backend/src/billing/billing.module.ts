import { Module } from '@nestjs/common';
import { VaultModule } from '../vault/vault.module';
import { BillingAdminController, BillingController } from './billing.controller';
import { BillingService } from './billing.service';

/** How agencies pay CarHub. The settings and the limits live in the entitlements module, which everybody can use. */
@Module({
  imports: [VaultModule],
  controllers: [BillingController, BillingAdminController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
