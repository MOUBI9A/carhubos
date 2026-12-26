import { Body, Controller, Delete, Get, Param, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { VAULT_MAX_FILE_SIZE_BYTES } from '../vault/dto/vault-file.dto';
import { ImportOldRentalRow, ImportOldRentalsDto, ListOldRentalsDto, OldRentalDto } from './dto/old-rentals.dto';
import { OldRentalsService } from './old-rentals.service';

type Me = { id: string; agencyId: string };

/** Contracts from the years before CarHub. Each agency sees only its own. */
@Controller()
@UseGuards(AuthGuard, CapabilitiesGuard)
@RequireCapabilities('customer.manage')
export class OldRentalsController {
  constructor(private readonly old: OldRentalsService) {}

  @Get('old-rentals')
  @RequireCapabilities('customer.view')
  list(@CurrentUser() user: Me, @Query() query: ListOldRentalsDto) {
    return this.old.list(user.agencyId, query.search, query.page);
  }

  @Post('old-rentals')
  addFor(@CurrentUser() user: Me, @Body() dto: ImportOldRentalRow) {
    return this.old.addFor(user.agencyId, dto, user.id);
  }

  @Post('old-rentals/import')
  importMany(@CurrentUser() user: Me, @Body() dto: ImportOldRentalsDto) {
    return this.old.importMany(user.agencyId, dto.rows, user.id);
  }

  @Post('customers/:customerId/old-rentals')
  add(@CurrentUser() user: Me, @Param('customerId') customerId: string, @Body() dto: OldRentalDto) {
    return this.old.add(user.agencyId, customerId, dto, user.id);
  }

  @Post('old-rentals/:id/paper')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: VAULT_MAX_FILE_SIZE_BYTES, files: 1 } }))
  addPaper(@CurrentUser() user: Me, @Param('id') id: string, @UploadedFile() file?: Express.Multer.File) {
    return this.old.addPaper(user.agencyId, id, file);
  }

  @Get('old-rentals/:id/paper')
  look(@CurrentUser() user: Me, @Param('id') id: string) {
    return this.old.look(user.agencyId, id, user.id);
  }

  @Delete('old-rentals/:id')
  remove(@CurrentUser() user: Me, @Param('id') id: string) {
    return this.old.remove(user.agencyId, id, user.id);
  }
}
