import { Controller, Get, Post, Body, Param, Patch, Delete, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CarsService } from './cars.service';
import { LocksService } from '../locks/locks.service';
import { CarPhotoDto, CreateCarDto, ImportCarsDto, ListCarsQueryDto, UpdateCarDto } from './dto/cars.dto';
import { PHOTO_LIMIT } from '../media/public-photos.service';
import { AuthGuard } from '../auth/auth.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { mayUse } from '../common/may-use';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AllowIncompleteOnboarding } from '../common/decorators/allow-incomplete-onboarding.decorator';

@Controller('cars')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class CarsController {
  constructor(
    private readonly carsService: CarsService,
    private readonly locks: LocksService,
  ) {}

  @AllowIncompleteOnboarding()
  @Post()
  @RequireCapabilities('fleet.manage')
  create(@CurrentUser() user: any, @Body() createCarDto: CreateCarDto) {
    return this.carsService.create(user.agencyId, createCarDto, user.id);
  }

  @AllowIncompleteOnboarding()
  /** Cars from an Excel file, at most 100 in one message. */
  @Post('import')
  @RequireCapabilities('fleet.manage')
  importMany(@CurrentUser() user: any, @Body() dto: ImportCarsDto) {
    return this.carsService.importMany(user.agencyId, dto.rows, user.id);
  }

  @Get()
  @RequireCapabilities('fleet.view')
  findAll(@CurrentUser() user: any, @Query() query: ListCarsQueryDto) {
    return this.carsService.findAll(user.agencyId, query, mayUse(user, 'finance.view'));
  }

  @Get(':id')
  @RequireCapabilities('fleet.view')
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.carsService.findOneDetailed(user.agencyId, id, mayUse(user, 'finance.view'));
  }

  @Patch(':id')
  @RequireCapabilities('fleet.manage')
  async update(@CurrentUser() user: any, @Param('id') id: string, @Body() updateCarDto: UpdateCarDto) {
    await this.locks.assertFree(user, id, 'edit');
    return this.carsService.update(user.agencyId, id, updateCarDto, user.id);
  }

  @AllowIncompleteOnboarding()
  @Post(':id/photos')
  @RequireCapabilities('fleet.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: PHOTO_LIMIT } }))
  addPhoto(@CurrentUser() user: any, @Param('id') id: string, @UploadedFile() file: Express.Multer.File) {
    return this.carsService.addPhoto(user.agencyId, id, file);
  }

  /** The photo people see first. */
  @Patch(':id/photos/main')
  @RequireCapabilities('fleet.manage')
  mainPhoto(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: CarPhotoDto) {
    return this.carsService.setMainPhoto(user.agencyId, id, dto.url);
  }

  @Post(':id/photos/remove')
  @RequireCapabilities('fleet.manage')
  removePhoto(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: CarPhotoDto) {
    return this.carsService.removePhoto(user.agencyId, id, dto.url);
  }

  @Delete(':id')
  @RequireCapabilities('fleet.manage')
  async remove(@CurrentUser() user: any, @Param('id') id: string) {
    await this.locks.assertFree(user, id, 'edit');
    return this.carsService.remove(user.agencyId, id, user.id);
  }
}
