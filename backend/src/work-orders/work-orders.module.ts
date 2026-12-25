import { Module } from '@nestjs/common';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { PublicModule } from '../public/public.module';

@Module({
  imports: [PrismaModule, AuditLogsModule, EntitlementsModule, PublicModule, AnalyticsModule],
  controllers: [WorkOrdersController],
  providers: [WorkOrdersService],
  exports: [WorkOrdersService],
})
export class WorkOrdersModule {}
