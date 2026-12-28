import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, MaxLength } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { DomainsService } from './domains.service';

class DomainDto {
  @IsString()
  @MaxLength(250)
  domain: string;
}

/** The address of the website: the free one, and the own domain. */
@Controller('website/domain')
@UseGuards(AuthGuard, CapabilitiesGuard)
@RequireCapabilities('settings.manage')
export class DomainsController {
  constructor(private readonly domains: DomainsService) {}

  @Get()
  async mine(@CurrentUser() user: any) {
    await this.domains.openSubdomain(user.agencyId);
    return this.domains.mine(user.agencyId);
  }

  @Put()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  connect(@CurrentUser() user: any, @Body() dto: DomainDto) {
    return this.domains.connect(user.agencyId, dto.domain, user.id);
  }

  @Post('check')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  check(@CurrentUser() user: any) {
    return this.domains.check(user.agencyId);
  }

  @Delete()
  remove(@CurrentUser() user: any) {
    return this.domains.disconnect(user.agencyId, user.id);
  }
}

@Controller('public')
export class HostsController {
  constructor(private readonly domains: DomainsService) {}

  @Get('hosts/:host')
  @Header('Cache-Control', 'public, max-age=60')
  host(@Param('host') host: string) {
    return this.domains.byHost(host);
  }
}
