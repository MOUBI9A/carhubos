import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AskForCarDto, MarketQueryDto, StayQueryDto, WaitForCarDto } from './dto/market.dto';
import { MarketService } from './market.service';
import { RequestsService } from './requests.service';
import { WaitingService } from './waiting.service';

/** Open to everybody, no account: the marketplace, the websites of the agencies, and the request for a car. */
@Controller('public')
export class MarketController {
  constructor(
    private readonly market: MarketService,
    private readonly requests: RequestsService,
    private readonly waiting: WaitingService,
  ) {}

  @Get('market')
  @Header('Cache-Control', 'public, max-age=20')
  search(@Query() query: MarketQueryDto) {
    return this.market.search(query);
  }

  @Get('market/addresses')
  @Header('Cache-Control', 'public, max-age=3600')
  addresses() {
    return this.market.addresses();
  }

  @Get('market/cars/:id')
  car(@Param('id') id: string, @Query() query: StayQueryDto) {
    return this.market.car(id, query);
  }

  @Get('sites/:slug')
  // Never kept: the owner opens the website right after a change and must see it.
  @Header('Cache-Control', 'no-store')
  site(@Param('slug') slug: string) {
    return this.market.site(slug);
  }

  @Get('sites/:slug/cars')
  @Header('Cache-Control', 'public, max-age=20')
  siteCars(@Param('slug') slug: string, @Query() query: MarketQueryDto) {
    return this.market.search(query, slug);
  }

  @Post('sites/:slug/visit')
  @HttpCode(204)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  async visit(@Param('slug') slug: string) {
    await this.market.visit(slug);
  }

  @Post('sites/:slug/waiting')
  @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 8), ttl: 60000 } })
  wait(@Param('slug') slug: string, @Body() dto: WaitForCarDto) {
    return this.waiting.join(slug, dto);
  }

  @Post('requests')
  @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 8), ttl: 60000 } })
  async ask(@Body() dto: AskForCarDto, @Req() req: Request) {
    // Logged in as a client: the request appears in their page, and the answer goes to their email.
    const client = await this.requests.whoAsks(req.cookies?.infinity_token);
    return client ? this.requests.ask({ ...dto, email: client.email }, client.id) : this.requests.ask(dto);
  }
}
