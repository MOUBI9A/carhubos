import { Body, Controller, Get, Patch, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto, LedgerQueryDto } from './dto/payments.dto';
import { LedgerService } from './ledger.service';
import { AuthGuard } from '../auth/auth.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('payments')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly ledger: LedgerService,
  ) {}

  @Get('ledger')
  @RequireCapabilities('finance.view')
  month(@CurrentUser() user: any, @Query() query: LedgerQueryDto) {
    return this.ledger.month(user.agencyId, query.month);
  }

  @Get('pending')
  @RequireCapabilities('payment.verify')
  findAllPending(@CurrentUser() user: any) {
    return this.paymentsService.findAllPending(user.agencyId);
  }

  @Get('open-invoices')
  @RequireCapabilities('finance.view')
  findOpenInvoices(@CurrentUser() user: any) {
    return this.paymentsService.findOpenInvoices(user.agencyId);
  }

  @Get('recent')
  @RequireCapabilities('finance.view')
  findRecent(@CurrentUser() user: any) {
    return this.paymentsService.findRecent(user.agencyId);
  }

  @Post()
  @RequireCapabilities('payment.record')
  create(@CurrentUser() user: any, @Body() dto: CreatePaymentDto) {
    return this.paymentsService.create(user.agencyId, user.id, user.role, dto);
  }

  @Patch(':id/verify')
  @RequireCapabilities('payment.verify')
  verify(@Param('id') id: string, @CurrentUser() user: any) {
    return this.paymentsService.verify(id, user.id, user.role, user.agencyId);
  }
}
