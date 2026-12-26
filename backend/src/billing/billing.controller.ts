import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { BankDto, OpenSalesDto, OrderDto, PlanDto, RefuseDto, StopDto } from './billing.dto';
import { BillingService } from './billing.service';
import { PlatformSettingsService } from './settings.service';

const PROOF = FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } });
const send = (res: Response, { name, pdf }: { name: string; pdf: Buffer }) => {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"` });
  res.end(pdf);
};

/** The plan of the agency. Looking needs `finance.view`; paying and stopping belong to the owner. */
@Controller('agency/billing')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @RequireCapabilities('finance.view')
  mine(@CurrentUser() user: any) {
    return this.billing.mine(user.agencyId, !!user.demo);
  }

  @Post('orders')
  @RequireCapabilities('billing.manage')
  order(@CurrentUser() user: any, @Body() dto: OrderDto) {
    return this.billing.order(user.agencyId, dto.planKey, dto.months, user.id);
  }

  @Post('orders/:id/sent')
  @HttpCode(200)
  @RequireCapabilities('billing.manage')
  @UseInterceptors(PROOF)
  sent(@CurrentUser() user: any, @Param('id') id: string, @UploadedFile() file?: Express.Multer.File) {
    return this.billing.sent(user.agencyId, id, file, user.id);
  }

  @Delete('orders/:id')
  @RequireCapabilities('billing.manage')
  cancel(@CurrentUser() user: any, @Param('id') id: string) {
    return this.billing.cancelOrder(user.agencyId, id);
  }

  @Post('stop')
  @HttpCode(200)
  @RequireCapabilities('billing.manage')
  stop(@CurrentUser() user: any, @Body() dto: StopDto) {
    return this.billing.stop(user.agencyId, dto.stop, user.id);
  }

  @Get('invoices/:id/pdf')
  @RequireCapabilities('finance.view')
  async pdf(@CurrentUser() user: any, @Param('id') id: string, @Res() res: Response) {
    send(res, await this.billing.paper(id, user.agencyId));
  }
}

/** The payments page of the person who runs CarHub. */
@Controller('saas-admin/billing')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ROOT_ADMIN')
export class BillingAdminController {
  constructor(
    private readonly billing: BillingService,
    private readonly settings: PlatformSettingsService,
  ) {}

  @Get()
  desk() {
    return this.billing.desk();
  }

  @Put('settings')
  async save(@Body() dto: BankDto) {
    const clean = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]));
    await this.settings.set(clean);
    return this.billing.desk();
  }

  @Post('open')
  @HttpCode(200)
  open(@Body() dto: OpenSalesDto, @CurrentUser() user: any) {
    return this.billing.openSales(dto.open, user.id);
  }

  @Patch('plans/:key')
  plan(@Param('key') key: string, @Body() dto: PlanDto) {
    return this.billing.updatePlan(key, Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)));
  }

  @Get('orders/:id/proof')
  proof(@Param('id') id: string) {
    return this.billing.proof(id);
  }

  @Post('orders/:id/accept')
  @HttpCode(200)
  accept(@Param('id') id: string, @CurrentUser() user: any) {
    return this.billing.accept(id, user.id);
  }

  @Post('orders/:id/refuse')
  @HttpCode(200)
  refuse(@Param('id') id: string, @Body() dto: RefuseDto, @CurrentUser() user: any) {
    return this.billing.refuse(id, dto.note, user.id);
  }

  @Get('invoices/:id/pdf')
  async pdf(@Param('id') id: string, @Res() res: Response) {
    send(res, await this.billing.paper(id));
  }
}
