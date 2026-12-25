import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { UpdatePricesDto } from './prices.dto';
import { PricesService } from './prices.service';

@Controller('prices')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class PricesController {
  constructor(private readonly prices: PricesService) {}

  /** The booking screen needs the rules to show the right price. */
  @Get()
  @RequireCapabilities('booking.view')
  rules(@CurrentUser() user: { agencyId: string }) {
    return this.prices.rules(user.agencyId);
  }

  @Patch()
  @RequireCapabilities('settings.manage')
  update(@CurrentUser() user: { id: string; agencyId: string }, @Body() dto: UpdatePricesDto) {
    return this.prices.update(user.agencyId, dto, user.id);
  }
}
