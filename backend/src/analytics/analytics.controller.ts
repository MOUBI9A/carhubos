import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { AutomationsService } from '../automations/automations.service';
import { AuthGuard } from '../auth/auth.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('analytics')
// The money of the agency: whoever may see the money pages, whatever their job title.
@UseGuards(AuthGuard, CapabilitiesGuard)
@RequireCapabilities('finance.view')
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly automations: AutomationsService,
  ) {}

  @Get('agency')
  getAgencyInsights(@CurrentUser() user: any) {
    return this.analyticsService.getAgencyInsights(user.agencyId);
  }

  @Get('financial-pulse')
  getFinancialPulse(@CurrentUser() user: any) {
    return this.analyticsService.getFinancialPulse(user.agencyId);
  }

  @Get('utilization')
  getUtilization(@CurrentUser() user: any) {
    return this.analyticsService.getUtilizationMetrics(user.agencyId);
  }

  @Get('command-centre')
  async getCommandCentre(@CurrentUser() user: any) {
    await this.automations.catchUp(user.agencyId);
    return this.analyticsService.getCommandCentre(user.agencyId);
  }

  @Get('erp-dashboard')
  getErpDashboard(@CurrentUser() user: any) {
    return this.analyticsService.getErpDashboard(user.agencyId);
  }

  @Get('car/:id')
  getCarPerformance(@CurrentUser() user: any, @Param('id') id: string) {
    return this.analyticsService.getCarPerformance(user.agencyId, id);
  }
}
