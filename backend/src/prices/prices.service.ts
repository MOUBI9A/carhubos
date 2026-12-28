import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../prisma/prisma.service';
import { PriceRules, readRules } from './price-rules';
import { UpdatePricesDto } from './prices.dto';

/** The price rules of an agency: long rentals, busy days, kilometers and extras. */
@Injectable()
export class PricesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async rules(agencyId: string): Promise<PriceRules> {
    const agency = await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { prices: true } });
    if (!agency) throw new NotFoundException('Agency not found');
    return readRules(agency.prices);
  }

  async update(agencyId: string, dto: UpdatePricesDto, actorId: string): Promise<PriceRules> {
    const before = await this.rules(agencyId);
    // Only what was sent changes; the rest of the list stays.
    const sent = Object.fromEntries(Object.entries(dto).filter(([, value]) => value !== undefined));
    const after = readRules({ ...before, ...sent });
    await this.prisma.agency.update({ where: { id: agencyId }, data: { prices: after as unknown as Prisma.InputJsonValue } });
    await this.auditLogs.log(agencyId, actorId, 'CHANGE_PRICES', 'AGENCY', agencyId, before, after);
    return after;
  }
}
