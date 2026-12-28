import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { PHOTO_LIMIT } from '../media/public-photos.service';
import { UpdateWebsiteDto } from './dto/website.dto';
import { WebsiteService } from './website.service';

const kindOf = (value: string): 'cover' | 'logo' => {
  if (value !== 'cover' && value !== 'logo') throw new BadRequestException('Unknown photo');
  return value;
};

/** The owner looks after the website of the agency. */
@Controller('website')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class WebsiteController {
  constructor(private readonly website: WebsiteService) {}

  @Get()
  @RequireCapabilities('settings.manage')
  mine(@CurrentUser() user: any) {
    return this.website.mine(user.agencyId);
  }

  @Patch()
  @RequireCapabilities('settings.manage')
  update(@CurrentUser() user: any, @Body() dto: UpdateWebsiteDto) {
    return this.website.update(user.agencyId, dto, user.id);
  }

  @Post('photo/:kind')
  @RequireCapabilities('settings.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: PHOTO_LIMIT } }))
  photo(@CurrentUser() user: any, @Param('kind') kind: string, @UploadedFile() file: Express.Multer.File) {
    return this.website.setPhoto(user.agencyId, kindOf(kind), file);
  }

  @Delete('photo/:kind')
  @RequireCapabilities('settings.manage')
  removePhoto(@CurrentUser() user: any, @Param('kind') kind: string) {
    return this.website.removePhoto(user.agencyId, kindOf(kind));
  }
}
