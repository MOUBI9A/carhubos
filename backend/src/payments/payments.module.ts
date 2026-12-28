import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { LedgerService } from './ledger.service';
import { PaymentsController } from './payments.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { AnalyticsModule } from '../analytics/analytics.module';

@Module({
  imports: [PrismaModule, AnalyticsModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, LedgerService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
