import { Controller, Get, Header } from '@nestjs/common';
import { PLAN_FIELDS } from '../billing/billing.service';
import { canReceive, PlatformSettingsService } from '../billing/settings.service';
import { soon } from '../billing/soon';
import { PrismaService } from '../prisma/prisma.service';

/** The prices everybody can read. What one agency has and pays is in src/billing, behind a login. */
@Controller()
export class EntitlementsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: PlatformSettingsService,
  ) {}

  @Get('platform/plans')
  @Header('Cache-Control', 'public, max-age=60')
  async plans() {
    const [settings, plans] = await Promise.all([
      this.settings.get(),
      this.prisma.plan.findMany({ where: { isPublic: true }, orderBy: { sortOrder: 'asc' }, select: PLAN_FIELDS }),
    ]);
    // `soon`: promised, but the service behind it is not connected yet.
    return { salesOpen: settings.salesOpen && canReceive(settings), trialDays: settings.trialDays, soon: soon(), plans };
  }
}
