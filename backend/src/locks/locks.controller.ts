import { Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { LocksService } from './locks.service';

@Controller('locks')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class LocksController {
  constructor(private readonly locks: LocksService) {}

  @Get('car/:carId')
  @RequireCapabilities('fleet.view')
  look(@CurrentUser() user: any, @Param('carId') carId: string) {
    return this.locks.look(user, carId, 'edit');
  }

  @Post('car/:carId')
  @RequireCapabilities('fleet.manage')
  takeCar(@CurrentUser() user: any, @Param('carId') carId: string) {
    return this.locks.take(user, carId, 'edit');
  }

  // POST, because a closing browser tab can only send a "beacon", and that is always a POST.
  @Post('car/:carId/release')
  @HttpCode(200)
  @RequireCapabilities('fleet.manage')
  releaseCar(@CurrentUser() user: any, @Param('carId') carId: string) {
    return this.locks.release(user, carId, 'edit');
  }

  @Post('booking/:carId')
  @RequireCapabilities('booking.create')
  takeBooking(@CurrentUser() user: any, @Param('carId') carId: string) {
    return this.locks.take(user, carId, 'booking');
  }

  @Post('booking/:carId/release')
  @HttpCode(200)
  @RequireCapabilities('booking.create')
  releaseBooking(@CurrentUser() user: any, @Param('carId') carId: string) {
    return this.locks.release(user, carId, 'booking');
  }
}
