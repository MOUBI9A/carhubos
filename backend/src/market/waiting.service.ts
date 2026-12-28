import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DEMO_SLUG } from '../auth/demo';
import { phoneKey } from '../common/phone';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { RefusalLogsService } from '../refusal-logs/refusal-logs.service';
import type { Category } from './category';
import { checkStay, DAY_MS } from './days';
import type { WaitForCarDto } from './dto/market.dto';

const MAX_A_DAY_PER_PHONE = 4;
const MAX_A_DAY_PER_AGENCY = 60;
/** The kinds of the website, in the words of the waiting list. */
const WANTED: Record<Category, string> = { CITY: 'ECONOMY', SEDAN: 'COMPACT', SUV: 'SUV', VAN: 'VAN', LUXURY: 'LUXURY' };

/** No car is free on the website of an agency? The visitor leaves a phone number, and the agency does not lose a client. */
@Injectable()
export class WaitingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly list: RefusalLogsService,
    @Optional() private readonly push?: PushService,
  ) {}

  async join(slug: string, dto: WaitForCarDto): Promise<{ ok: true }> {
    const stay = checkStay(dto.from, dto.to);
    const name = dto.name.replace(/\s+/g, ' ').trim();
    const phone = dto.phone.trim();
    if (!name || phoneKey(phone).length < 8) throw new BadRequestException('Write your name and a phone number.');
    const agency = await this.prisma.agency.findFirst({
      where: { subdomain: slug.toLowerCase(), deletedAt: null, status: 'ACTIVE', siteOn: true },
      select: { id: true },
    });
    if (!agency) throw new NotFoundException('Agency not found');
    // A program filled the hidden field: it sees a normal answer, and nothing is saved.
    // On the public demo nobody would ever read it.
    if (dto.website || slug.toLowerCase() === DEMO_SLUG) return { ok: true };

    const recent = await this.prisma.refusalLog.findMany({
      where: { agencyId: agency.id, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
      select: { customerPhone: true, status: true, requestedStartDate: true, requestedEndDate: true },
      take: MAX_A_DAY_PER_AGENCY + 1,
    });
    const mine = recent.filter((r) => phoneKey(r.customerPhone) === phoneKey(phone));
    if (mine.some((r) => r.status === 'WAITING' && +r.requestedStartDate === +stay.start && +r.requestedEndDate === +stay.end)) return { ok: true };
    if (mine.length >= MAX_A_DAY_PER_PHONE || recent.length >= MAX_A_DAY_PER_AGENCY) {
      throw new HttpException('Too many requests today. Please call the agency.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const log = await this.list.create(agency.id, {
      customerName: name,
      customerPhone: phone,
      requestedCarType: dto.type ? WANTED[dto.type as Category] : 'ANY',
      requestedStartDate: stay.from,
      requestedEndDate: stay.to,
    });
    const team = await this.prisma.user.findMany({ where: { agencyId: agency.id, role: { in: ['OWNER', 'MANAGER', 'AGENT'] } }, select: { id: true } });
    // The list is what matters: a bell that fails does not lose the client.
    await tell(this.prisma, this.push, team.map((m) => m.id), { type: 'WAITING', title: 'A client waits for a car', body: `${name}, ${stay.from} → ${stay.to}`, relatedType: 'RefusalLog', relatedId: log.id }).catch(() => undefined);
    return { ok: true };
  }
}
