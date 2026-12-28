import { Global, Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { BenefitsService } from './benefits.service';
import { CareController, OffersLinkController } from './care.controller';
import { CareService } from './care.service';

/** Bookings, reminders, contracts and the page of the client all ask it something. */
@Global()
@Module({ imports: [AuditLogsModule], controllers: [CareController, OffersLinkController], providers: [CareService, BenefitsService], exports: [CareService, BenefitsService] })
export class CareModule {}
