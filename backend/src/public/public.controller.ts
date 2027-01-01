import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { PublicService } from './public.service';

@Controller('public')
export class PublicController {
  constructor(
    private readonly publicService: PublicService,
  ) {}

  @Get('estimates/:token')
  async getPublicEstimate(@Param('token') token: string) {
    return this.publicService.getPublicEstimate(token);
  }

  @Post('estimates/:token/approve')
  async approvePublicEstimate(
    @Param('token') token: string,
    @Body() body: { customerName?: string; signature?: string; notes?: string },
  ) {
    return this.publicService.approvePublicEstimate(token, body || {});
  }
}
