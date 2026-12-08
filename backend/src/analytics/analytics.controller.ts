import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('analytics')
@UseGuards(AuthGuard, RolesGuard, CapabilitiesGuard)
@Roles('OWNER', 'MANAGER', 'ROOT_ADMIN')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('agency')
  @RequireCapabilities('reports.view')
  getAgencyInsights(@CurrentUser() user: any) {
    return this.analyticsService.getAgencyInsights(user.agencyId);
  }

  @Get('financial-pulse')
  @RequireCapabilities('reports.view')
  getFinancialPulse(@CurrentUser() user: any) {
    return this.analyticsService.getFinancialPulse(user.agencyId);
  }

  @Get('utilization')
  @RequireCapabilities('reports.view')
  getUtilization(@CurrentUser() user: any) {
    return this.analyticsService.getUtilizationMetrics(user.agencyId);
  }

  @Get('command-centre')
  @RequireCapabilities('reports.view')
  getCommandCentre(@CurrentUser() user: any) {
    return this.analyticsService.getCommandCentre(user.agencyId);
  }

  @Get('erp-dashboard')
  @RequireCapabilities('reports.view')
  getErpDashboard(@CurrentUser() user: any) {
    return this.analyticsService.getErpDashboard(user.agencyId);
  }

  @Get('car/:id')
  @RequireCapabilities('reports.view')
  getCarPerformance(@CurrentUser() user: any, @Param('id') id: string) {
    return this.analyticsService.getCarPerformance(user.agencyId, id);
  }
}
