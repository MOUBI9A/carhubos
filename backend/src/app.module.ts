import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { AgenciesModule } from './agencies/agencies.module';
import { CarsModule } from './cars/cars.module';
import { BookingsModule } from './bookings/bookings.module';
import { CustomersModule } from './customers/customers.module';
import { TasksModule } from './tasks/tasks.module';
import { DocumentsModule } from './documents/documents.module';
import { AutomationsModule } from './automations/automations.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { PublicModule } from './public/public.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SaasAdminModule } from './saas-admin/saas-admin.module';
import { ContractsModule } from './contracts/contracts.module';
import { InspectionsModule } from './inspections/inspections.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { RefusalLogsModule } from './refusal-logs/refusal-logs.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { HubModule } from './hub/hub.module';
import { PdfEngineModule } from './pdf-engine/pdf-engine.module';
import { StripeModule } from './integrations/stripe/stripe.module';
import { TwilioModule } from './integrations/twilio/twilio.module';
import { PaymentsModule } from './payments/payments.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { AiVisionModule } from './ai-vision/ai-vision.module';
import { ExpensesModule } from './expenses/expenses.module';
import { SearchModule } from './common/search/search.module';
import { TrustModule } from './trust/trust.module';
import { AgencyStaffModule } from './agency-staff/agency-staff.module';
import { ConsentModule } from './consent/consent.module';
import { PortalModule } from './portal/portal.module';
import { EntitlementsModule } from './entitlements/entitlements.module';
import { AccidentsModule } from './accidents/accidents.module';
import { PaymentGatewayModule } from './payment-gateway/payment-gateway.module';
import { CheckoutModule } from './checkout/checkout.module';
import { VaultModule } from './vault/vault.module';
import { PricingModule } from './pricing/pricing.module';
import { GuardianModule } from './guardian/guardian.module';
import { EmailModule } from './email/email.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { DiagnosticsModule } from './diagnostics/diagnostics.module';
import { WorkOrdersModule } from './work-orders/work-orders.module';
import { PartsModule } from './parts/parts.module';
import { AiOperationsModule } from './ai-operations/ai-operations.module';

const throttleLimit = Number(process.env.THROTTLE_LIMIT ?? 100);

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const redisUrl = config.get<string>('REDIS_URL');
        if (process.env.NODE_ENV === 'production' && !redisUrl) {
          console.warn(
            '[throttler] REDIS_URL not set — using in-memory rate limiting (per-process, not shared across replicas). Set REDIS_URL for multi-replica limiting.',
          );
        }
        return {
          throttlers: [
            {
              ttl: 60000,
              limit: Number.isFinite(throttleLimit) && throttleLimit > 0 ? throttleLimit : 100,
            },
          ],
          // P1-07: shared Redis store (ONE counter across replicas) when REDIS_URL
          // is configured. When unset (local dev / e2e & Playwright CI, which run
          // no Redis service) fall back to the in-memory store instead of crashing
          // startup — those environments are single-process.
          ...(redisUrl ? { storage: new ThrottlerStorageRedisService(redisUrl) } : {}),
        };
      },
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    UsersModule,
    AgenciesModule,
    CarsModule,
    BookingsModule,
    CustomersModule,
    TasksModule,
    DocumentsModule,
    AutomationsModule,
    AnalyticsModule,
    PublicModule,
    NotificationsModule,
    SaasAdminModule,
    ContractsModule,
    InspectionsModule,
    AuditLogsModule,
    RefusalLogsModule,
    MaintenanceModule,
    HubModule,
    PdfEngineModule,
    StripeModule,
    TwilioModule,
    PaymentsModule,
    WebhooksModule,
    AiVisionModule,
    ExpensesModule,
    SearchModule,
    TrustModule,
    AgencyStaffModule,
    ConsentModule,
    PortalModule,
    EntitlementsModule,
    AccidentsModule,
    PaymentGatewayModule,
    CheckoutModule,
    VaultModule,
    PricingModule,
    GuardianModule,
    EmailModule,
    OnboardingModule,
    DiagnosticsModule,
    WorkOrdersModule,
    PartsModule,
    AiOperationsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
