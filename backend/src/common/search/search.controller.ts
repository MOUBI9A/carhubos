import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { SearchService } from './search.service';
import { AuthGuard } from '../../auth/auth.guard';
import { CurrentUser } from '../decorators/current-user.decorator';
import { CapabilitiesGuard } from '../guards/capabilities.guard';
import { RequireCapabilities } from '../decorators/require-capabilities.decorator';
import { SearchQueryDto } from './search-query.dto';

@Controller('search')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  // The combined response contains all three domains, including related
  // customer/car details inside bookings; require permission for every one.
  @RequireCapabilities('fleet.view', 'customer.view', 'booking.view')
  search(@CurrentUser() user: any, @Query() query: SearchQueryDto) {
    return this.searchService.search(user.agencyId, query.q ?? '');
  }
}
