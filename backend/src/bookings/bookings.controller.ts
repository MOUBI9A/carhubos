import { Controller, Delete, Get, Post, Body, Param, Query, UseGuards, Patch, Res } from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { ExtensionsService } from './extensions.service';
import { AnswerExtensionDto } from './dto/extension.dto';
import { LocksService } from '../locks/locks.service';
import { AutomationsService } from '../automations/automations.service';
import { sendPdf } from '../contracts/contracts.controller';
import { ContractsService } from '../contracts/contracts.service';
import { ExtrasService } from './extras.service';
import { ChangesService } from './changes.service';
import { ChangeBookingDto } from './dto/change.dto';
import { AddExtraDto, CreateBookingDto, UpdateBookingStatusDto } from './dto/bookings.dto';
import { HandoverDto } from './dto/handover.dto';
import { CaptureDepositDto, UpdateDepositDto } from './dto/deposit.dto';
import { mayUse } from '../common/may-use';
import { seenBy } from './seen-by';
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
    private readonly contracts: ContractsService,
    private readonly changes: ChangesService,
  ) {}

  @Post()
  @RequireCapabilities('booking.create')
  async create(@CurrentUser() user: any, @Body() createBookingDto: CreateBookingDto) {
    if (createBookingDto.price !== undefined) await this.bookingsService.assertMayChangePrice(user);
    if (createBookingDto.overrideReason) await this.bookingsService.assertMayUnblock(user);
    // While a colleague is booking this car, nobody else can take it.
    await this.locks.assertFree(user, createBookingDto.carId, 'booking');
    const booking = await this.bookingsService.create(
      user.agencyId,
      createBookingDto,
      user.id,
      undefined,
      await this.bookingsService.may(user, 'booking.manage'),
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
    @Query('depositStatus') depositStatus?: string,
  ) {
    // Late cars must show as late, even if the server slept through its timer.
    await this.automations.catchUp(user.agencyId);
    // Every param is optional and additive — omitting all of them returns the
    // same flat array as before (see BookingsService.findAll's doc comment).
    const found = await this.bookingsService.findAll(user.agencyId, {
      status,
      depositStatus,
      from,
      to,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
    return Array.isArray(found) ? found.map((b) => seenBy(user, b)) : { ...found, items: found.items.map((b) => seenBy(user, b)) };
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
  async findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return seenBy(user, await this.bookingsService.findOne(user.agencyId, id));
  }

  @Patch(':id/status')
  @RequireCapabilities('booking.manage')
  updateStatus(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: UpdateBookingStatusDto,
  ) {
    return this.bookingsService.updateStatus(user.agencyId, id, dto.status, user.id, dto, mayUse(user, 'payment.verify'));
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
    return this.extras.remove(user.agencyId, id, extraId, user.id, mayUse(user, 'payment.verify'));
  }

  /** Yes or no to a client who asks to keep the car longer. */
  @Patch(':id/extension')
  @RequireCapabilities('booking.manage')
  answerExtension(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: AnswerExtensionDto) {
    return this.extensions.answer(user.agencyId, id, dto.accept, user.id);
  }

  /** "What would it cost?": the new price and if the car is free, before anything is saved. */
  @Get(':id/change')
  @RequireCapabilities('booking.manage')
  lookAtChange(@CurrentUser() user: any, @Param('id') id: string, @Query() dto: ChangeBookingDto) {
    return this.changes.look(user.agencyId, id, dto);
  }

  /** Other days, another car or another price for a booking that is not finished. */
  @Patch(':id')
  @RequireCapabilities('booking.manage')
  async change(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: ChangeBookingDto) {
    if (dto.price !== undefined || dto.giveBack) await this.bookingsService.assertMayChangePrice(user);
    if (dto.carId) await this.locks.assertFree(user, dto.carId, 'booking');
    const { signAgain } = await this.changes.change(user.agencyId, id, dto, user.id);
    if (dto.carId) await this.locks.release(user, dto.carId, 'booking');
    return { signAgain, booking: seenBy(user, await this.bookingsService.findOne(user.agencyId, id)) };
  }

  /** Where and at what hour the car is given and taken back, and a word for the team. */
  @Patch(':id/handover')
  @RequireCapabilities('booking.manage')
  handover(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: HandoverDto) {
    return this.bookingsService.handover(user.agencyId, id, dto, user.id);
  }

  /** Set deposit amount while still PENDING (contract-time capture). */
  @Post(':id/deposit')
  @RequireCapabilities('deposit.manage')
  async captureDeposit(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: CaptureDepositDto,
  ) {
    const saved = await this.bookingsService.captureDeposit(user.agencyId, id, user.id, dto);
    // A contract that waits for the client says the new deposit.
    await this.contracts.renew(user.agencyId, id, false);
    return saved;
  }

  /** HOLD / RETURN / CLAIM deposit transitions. */
  @Patch(':id/deposit')
  @RequireCapabilities('deposit.manage')
  async updateDeposit(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: UpdateDepositDto,
  ) {
    const saved = await this.bookingsService.updateDeposit(user.agencyId, id, user.id, dto);
    // It can be received another way than planned: a contract that waits for the client says it.
    if (dto.action === 'HOLD' && !['COMPLETED', 'CANCELLED'].includes(saved.status)) await this.contracts.renew(user.agencyId, id, false);
    return saved;
  }

  @Get(':id/contract')
  @RequireCapabilities('booking.view')
  async getContract(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.contracts.pdfOf(user.agencyId, id), `contract-${id.slice(0, 8)}`);
  }
}
