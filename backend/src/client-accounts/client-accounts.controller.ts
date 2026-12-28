import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, MaxLength } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { ClientAccountsService } from './client-accounts.service';

export class SpaceKeyDto {
  @IsString() @MaxLength(140) key!: string;
}

/** The link an agency sends to its client. The key travels in the body, so it never stands in a log. */
@Controller('public/my-space')
export class SpaceLinkController {
  constructor(private readonly accounts: ClientAccountsService) {}

  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 20), ttl: 60000 } })
  open(@Body() dto: SpaceKeyDto) {
    return this.accounts.open(dto.key);
  }
}

@Controller('client-space')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class ClientSpaceController {
  constructor(private readonly accounts: ClientAccountsService) {}

  @Get(':customerId')
  @RequireCapabilities('customer.view')
  state(@CurrentUser() user: { agencyId: string }, @Param('customerId') customerId: string) {
    return this.accounts.stateOf(user.agencyId, customerId);
  }
}
