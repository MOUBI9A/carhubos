import { Controller, Delete, Get, Post, Body, Param, Query, UseGuards, Patch, Res } from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { ExtensionsService } from './extensions.service';
import { AnswerExtensionDto } from './dto/extension.dto';
import { LocksService } from '../locks/locks.service';
import { AutomationsService } from '../automations/automations.service';
import { ExtrasService } from './extras.service';
import { AddExtraDto, CreateBookingDto, UpdateBookingStatusDto } from './dto/bookings.dto';
import { CaptureDepositDto, UpdateDepositDto } from './dto/deposit.dto';
import { AuthGuard } from '../auth/auth.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { Response } from 'express';

@Controller('bookings')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly automations: AutomationsService,
    private readonly extensions: ExtensionsService,
    private readonly locks: LocksService,
    private readonly extras: ExtrasService,
  ) {}

  @Post()
  @RequireCapabilities('booking.create')
  async create(@CurrentUser() user: any, @Body() createBookingDto: CreateBookingDto) {
    if (createBookingDto.price !== undefined) await this.bookingsService.assertMayChangePrice(user);
    // While a colleague is booking this car, nobody else can take it.
    await this.locks.assertFree(user, createBookingDto.carId, 'booking');
    const booking = await this.bookingsService.create(
      user.agencyId,
      createBookingDto,
      user.id,
    );
    await this.locks.release(user, createBookingDto.carId, 'booking');
    return booking;
  }

  @Get()
  @RequireCapabilities('booking.view')
  async findAll(
    @CurrentUser() user: any,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    // Late cars must show as late, even if the server slept through its timer.
    await this.automations.catchUp(user.agencyId);
    // Every param is optional and additive — omitting all of them returns the
    // same flat array as before (see BookingsService.findAll's doc comment).
    return this.bookingsService.findAll(user.agencyId, {
      status,
      from,
      to,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get('pricing/quote')
  @RequireCapabilities('booking.view')
  getPricingQuote(
    @CurrentUser() user: any,
    @Query('carId') carId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.bookingsService.getPricingQuote(user.agencyId, carId, startDate, endDate);
  }

  @Get(':id')
  @RequireCapabilities('booking.view')
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.bookingsService.findOne(user.agencyId, id);
  }

  @Patch(':id/status')
  @RequireCapabilities('booking.manage')
  updateStatus(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: UpdateBookingStatusDto,
  ) {
    return this.bookingsService.updateStatus(user.agencyId, id, dto.status, user.id, dto);
  }

  /** Adds a cost to the bill: child seat, fuel, damage… */
  @Post(':id/extras')
  @RequireCapabilities('booking.manage')
  addExtra(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: AddExtraDto) {
    return this.extras.add(user.agencyId, id, dto, user.id);
  }

  @Delete(':id/extras/:extraId')
  @RequireCapabilities('booking.manage')
  removeExtra(@CurrentUser() user: any, @Param('id') id: string, @Param('extraId') extraId: string) {
    return this.extras.remove(user.agencyId, id, extraId, user.id);
  }

  /** Yes or no to a client who asks to keep the car longer. */
  @Patch(':id/extension')
  @RequireCapabilities('booking.manage')
  answerExtension(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: AnswerExtensionDto) {
    return this.extensions.answer(user.agencyId, id, dto.accept, user.id);
  }

  /** Set deposit amount while still PENDING (contract-time capture). */
  @Post(':id/deposit')
  @RequireCapabilities('deposit.manage')
  captureDeposit(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: CaptureDepositDto,
  ) {
    return this.bookingsService.captureDeposit(user.agencyId, id, user.id, dto);
  }

  /** HOLD / RETURN / CLAIM deposit transitions. */
  @Patch(':id/deposit')
  @RequireCapabilities('deposit.manage')
  updateDeposit(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: UpdateDepositDto,
  ) {
    return this.bookingsService.updateDeposit(user.agencyId, id, user.id, dto);
  }

  @Get(':id/contract')
  @RequireCapabilities('booking.view')
  async getContract(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const pdfBuffer = await this.bookingsService.generateContractPdf(user.agencyId, id);
    
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename=contract-${id.slice(0, 8)}.pdf`,
      'Content-Length': pdfBuffer.length,
    });
    
    res.end(pdfBuffer);
  }
}
