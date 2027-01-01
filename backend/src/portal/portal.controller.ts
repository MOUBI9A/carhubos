import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RenterGuard } from './guards/renter.guard';
import { PortalService } from './portal.service';
import { PortalBookingsService } from './portal-bookings.service';
import { RequestsService } from '../market/requests.service';
import { ExtensionsService } from '../bookings/extensions.service';
import { AskExtensionDto } from '../bookings/dto/extension.dto';
import { RequestBookingDto } from './dto/request-booking.dto';
import { ClientProfileDto } from './dto/client-profile.dto';
import { CareService } from '../care/care.service';
import { ClientYesNoDto } from '../care/dto/care.dto';
import { SpaceKeyDto } from '../client-accounts/client-accounts.controller';
import { ClientAccountsService } from '../client-accounts/client-accounts.service';
import { ConsentService } from '../consent/consent.service';
import { UsersService } from '../users/users.service';
import { CreateRenterDocumentDto } from './dto/create-renter-document.dto';
import {
  VAULT_ALLOWED_MIME_TYPES,
  VAULT_MAX_FILE_SIZE_BYTES,
} from '../vault/dto/vault-file.dto';

/**
 * Renter self-service portal. `AuthGuard` authenticates; `RenterGuard` restricts
 * to the RENTER identity (or ROOT_ADMIN). Every handler passes ONLY the caller's
 * own `user.id` down — no handler accepts a caller-supplied user/agency id — so
 * these endpoints are self-only by construction.
 */
@Controller('portal')
@UseGuards(AuthGuard, RenterGuard)
export class PortalController {
  constructor(
    private readonly portalService: PortalService,
    private readonly consentService: ConsentService,
    private readonly usersService: UsersService,
    private readonly portalBookings: PortalBookingsService,
    private readonly requests: RequestsService,
    private readonly extensions: ExtensionsService,
    private readonly accounts: ClientAccountsService,
    private readonly care: CareService,
  ) {}

  @Get('me')
  me(@CurrentUser() user: any) {
    return this.portalService.me(user.id);
  }

  /**
   * (Re)issue the caller's own Trust Vault QR bearer token. Previously this
   * was only ever set for the seeded demo renter (seed-roles.js) — no route
   * called `UsersService.generateTrustQr` at all, so a real renter had no way
   * to get one. Returns only `{ qrHash }`: the service's own update result is
   * a full `User` row (includes the password hash), which must never reach
   * the wire.
   */
  @Post('trust-qr')
  async issueTrustQr(@CurrentUser() user: any) {
    const updated = await this.usersService.generateTrustQr(user.id);
    return { qrHash: updated.qrHash };
  }

  @Get('documents')
  documents(@CurrentUser() user: any) {
    return this.portalService.documents(user.id);
  }

  @Post('documents')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: VAULT_MAX_FILE_SIZE_BYTES },
      fileFilter: (_req, file, cb) => {
        if (!VAULT_ALLOWED_MIME_TYPES.includes(file.mimetype as any)) {
          cb(
            new BadRequestException(
              `Unsupported file type "${file.mimetype}". Allowed: ${VAULT_ALLOWED_MIME_TYPES.join(', ')}.`,
            ),
            false,
          );
          return;
        }
        cb(null, true);
      },
    }),
  )
  uploadDocument(
    @CurrentUser() user: any,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateRenterDocumentDto,
  ) {
    return this.portalService.createDocument(user.id, dto, file);
  }

  @Get('documents/:id/download-url')
  getDocumentDownloadUrl(@CurrentUser() user: any, @Param('id') id: string) {
    return this.portalService.getDocumentDownloadUrl(user.id, id);
  }

  @Delete('documents/:id')
  deleteDocument(@CurrentUser() user: any, @Param('id') id: string) {
    return this.portalService.deleteDocument(user.id, id);
  }

  /** Phone and paper numbers, written one time for all rentals. */
  @Get('profile')
  profile(@CurrentUser() user: any) {
    return this.accounts.profile(user.id);
  }

  @Put('profile')
  saveProfile(@CurrentUser() user: any, @Body() dto: ClientProfileDto) {
    return this.accounts.saveProfile(user.id, dto);
  }

  /** What this client pays less at each agency, and who may write to them. */
  @Get('benefits')
  benefits(@CurrentUser() user: any) {
    return this.care.forClient(user.id);
  }

  @Put('offers')
  offers(@CurrentUser() user: any, @Body() dto: ClientYesNoDto) {
    return this.care.clientSays(user.id, dto.customerId, dto.ok);
  }

  /** The link of one more agency, opened by somebody who has an account already. */
  @Post('join')
  join(@CurrentUser() user: any, @Body() dto: SpaceKeyDto) {
    return this.accounts.join(user.id, dto.key);
  }

  @Get('bookings')
  bookings(@CurrentUser() user: any) {
    return this.portalService.bookings(user.id);
  }

  /** Asked from agencies that do not know this client yet. */
  @Get('requests')
  asked(@CurrentUser() user: any) {
    return this.requests.ofUser(user.id);
  }

  /** Ask for a car online. The agency still has to approve it. */
  @Post('bookings')
  requestBooking(@CurrentUser() user: any, @Body() dto: RequestBookingDto) {
    return this.portalBookings.request(user.id, dto);
  }

  /** The client changed their mind before the agency answered. */
  @Post('bookings/:id/cancel')
  cancelBooking(@CurrentUser() user: any, @Param('id') id: string) {
    return this.portalBookings.cancel(user.id, id);
  }

  @Post('requests/:id/cancel')
  cancelRequest(@CurrentUser() user: any, @Param('id') id: string) {
    return this.requests.withdraw(user.id, id);
  }

  /** Ask to keep the car longer. The agency says yes or no. */
  @Post('bookings/:id/extension')
  askExtension(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: AskExtensionDto) {
    return this.extensions.ask(user.id, id, dto.newEndDate);
  }

  @Get('notifications')
  notifications(@CurrentUser() user: any) {
    return this.portalService.notifications(user.id);
  }

  @Patch('notifications/:id/read')
  markNotificationRead(@CurrentUser() user: any, @Param('id') id: string) {
    return this.portalService.markNotificationRead(user.id, id);
  }

  @Get('consent')
  listConsent(@CurrentUser() user: any) {
    return this.consentService.listForRenter(user.id);
  }

  @Post('consent/:id/approve')
  approveConsent(@CurrentUser() user: any, @Param('id') id: string) {
    return this.consentService.approve(user.id, id);
  }

  @Post('consent/:id/revoke')
  revokeConsent(@CurrentUser() user: any, @Param('id') id: string) {
    return this.consentService.revoke(user.id, id);
  }
}
