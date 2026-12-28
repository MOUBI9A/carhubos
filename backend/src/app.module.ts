import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { VisitorThrottlerGuard } from './common/guards/visitor-throttler.guard';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { AgenciesModule } from './agencies/agencies.module';
import { LocksModule } from './locks/locks.module';
import { FinesModule } from './fines/fines.module';
import { SafetyModule } from './safety/safety.module';
import { PushModule } from './push/push.module';
import { PricesModule } from './prices/prices.module';
import { MarketModule } from './market/market.module';
import { MediaModule } from './media/media.module';
import { RemindersModule } from './reminders/reminders.module';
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
import { BillingModule } from './billing/billing.module';
import { DomainsModule } from './domains/domains.module';
import { EntitlementsModule } from './entitlements/entitlements.module';
import { AccidentsModule } from './accidents/accidents.module';
import { PaymentGatewayModule } from './payment-gateway/payment-gateway.module';
import { CheckoutModule } from './checkout/checkout.module';
import { VaultModule } from './vault/vault.module';
import { GuardianModule } from './guardian/guardian.module';
import { EmailModule } from './email/email.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { DiagnosticsModule } from './diagnostics/diagnostics.module';
import { WorkOrdersModule } from './work-orders/work-orders.module';
import { PartsModule } from './parts/parts.module';
import { BillsModule } from './bills/bills.module';
import { ReviewsModule } from './reviews/reviews.module';
import { FeedbackModule } from './feedback/feedback.module';
import { CareModule } from './care/care.module';
import { ClientAccountsModule } from './client-accounts/client-accounts.module';
import { ClientMessagesModule } from './client-messages/client-messages.module';
import { CalendarModule } from './calendar/calendar.module';

const throttleLimit = Number(process.env.THROTTLE_LIMIT ?? 100);

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: Number.isFinite(throttleLimit) && throttleLimit > 0 ? throttleLimit : 100,
      },
    ]),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    UsersModule,
    AgenciesModule,
    CarsModule,
    LocksModule,
    RemindersModule,
    MediaModule,
    MarketModule,
    PricesModule,
    PushModule,
    SafetyModule,
    FinesModule,
    BillsModule,
    ReviewsModule,
    FeedbackModule,
    CareModule,
    ClientAccountsModule,
    ClientMessagesModule,
    CalendarModule,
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
    BillingModule,
    DomainsModule,
    AccidentsModule,
    PaymentGatewayModule,
    CheckoutModule,
    VaultModule,
    GuardianModule,
    EmailModule,
    OnboardingModule,
    DiagnosticsModule,
    WorkOrdersModule,
    PartsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: VisitorThrottlerGuard,
    },
  ],
})
export class AppModule {}
