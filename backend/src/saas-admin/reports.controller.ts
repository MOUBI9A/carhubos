import { Controller, Get, Res, UseGuards, NotImplementedException } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import type { Response } from 'express';

@Controller('reports')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class ReportsController {
  /**
   * Generates a Fleet Health Audit PDF
   */
  @Get('fleet-audit')
  @RequireCapabilities('reports.view')
  async downloadFleetAudit(@Res() res: Response) {
    void res;
    throw new NotImplementedException('Fleet health audit report is not available yet.');
  }
}
