import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { CreateFineDto, UpdateFineDto, WhoQueryDto } from './fines.dto';
import { FinesService } from './fines.service';

type Me = { id: string; agencyId: string };

@Controller('fines')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class FinesController {
  constructor(private readonly fines: FinesService) {}

  @Get()
  @RequireCapabilities('booking.view')
  list(@CurrentUser() user: Me) {
    return this.fines.list(user.agencyId);
  }

  @Get('who')
  @RequireCapabilities('booking.view')
  who(@CurrentUser() user: Me, @Query() query: WhoQueryDto) {
    return this.fines.who(user.agencyId, query.carId, query.at);
  }

  @Post()
  @RequireCapabilities('booking.manage')
  create(@CurrentUser() user: Me, @Body() dto: CreateFineDto) {
    return this.fines.create(user.agencyId, dto, user.id);
  }

  @Post(':id/charge')
  @RequireCapabilities('booking.manage')
  charge(@CurrentUser() user: Me, @Param('id') id: string) {
    return this.fines.charge(user.agencyId, id, user.id);
  }

  @Patch(':id')
  @RequireCapabilities('booking.manage')
  update(@CurrentUser() user: Me, @Param('id') id: string, @Body() dto: UpdateFineDto) {
    return this.fines.update(user.agencyId, id, dto);
  }

  @Delete(':id')
  @RequireCapabilities('booking.manage')
  remove(@CurrentUser() user: Me, @Param('id') id: string) {
    return this.fines.remove(user.agencyId, id, user.id);
  }
}
