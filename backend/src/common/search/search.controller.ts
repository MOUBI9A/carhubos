import { Controller, ForbiddenException, Get, Query, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AuthGuard } from '../../auth/auth.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { CurrentUser } from '../decorators/current-user.decorator';
import { SearchService } from './search.service';

class SearchQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

@Controller('search')
@UseGuards(AuthGuard)
export class SearchController {
  constructor(
    private readonly searchService: SearchService,
    private readonly prisma: PrismaService,
  ) {}

  /** Everybody in the agency may search, and finds only what they may see on the other pages. */
  @Get()
  async search(@CurrentUser() user: { id: string; agencyId?: string | null }, @Query() query: SearchQueryDto) {
    if (!user.agencyId) throw new ForbiddenException('You are not in an agency.');
    const member = await this.prisma.agencyMembership.findUnique({ where: { userId_agencyId: { userId: user.id, agencyId: user.agencyId } }, select: { capabilities: true } });
    const may = (right: string) => !!member?.capabilities.includes(right);
    return this.searchService.search(user.agencyId, query.q ?? '', { cars: may('fleet.view'), customers: may('customer.view'), bookings: may('booking.view') });
  }
}
