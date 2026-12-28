import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { RequestsService } from './requests.service';

/** The requests that came from the website, for the team of the agency. */
@Controller('web-requests')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get()
  @RequireCapabilities('booking.view')
  list(@CurrentUser() user: any) {
    return this.requests.list(user.agencyId);
  }

  @Get('count')
  @RequireCapabilities('booking.view')
  count(@CurrentUser() user: any) {
    return this.requests.count(user.agencyId);
  }

  @Post(':id/accept')
  @RequireCapabilities('booking.create', 'booking.manage', 'customer.manage')
  accept(@CurrentUser() user: any, @Param('id') id: string) {
    return this.requests.accept(user.agencyId, id, user.id);
  }

  @Post(':id/decline')
  @RequireCapabilities('booking.manage')
  decline(@CurrentUser() user: any, @Param('id') id: string) {
    return this.requests.decline(user.agencyId, id, user.id);
  }
}
