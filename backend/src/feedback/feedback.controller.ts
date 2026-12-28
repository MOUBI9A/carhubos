import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { AllowIncompleteOnboarding } from '../common/decorators/allow-incomplete-onboarding.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { FeedbackService, type Writer } from './feedback.service';

class PlaceDto {
  /** Only the path: what comes after "?" can hold a private key. */
  @IsString()
  @MaxLength(200)
  @Matches(/^\/[^?#]*$/)
  page: string;
}

class TellDto extends PlaceDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  text: string;
}

/** "Tell us what is hard": every person with an account can write, also inside the demo. */
@Controller('feedback')
@UseGuards(AuthGuard)
@AllowIncompleteOnboarding()
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  tell(@CurrentUser() user: Writer, @Body() dto: TellDto) {
    return this.feedback.write(user, dto.text, dto.page);
  }
}

/** A page was opened. Nobody is named: one number goes up. */
@Controller('public/opened')
export class PageOpenController {
  constructor(private readonly feedback: FeedbackService) {}

  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @HttpCode(204)
  @Post()
  async opened(@Body() dto: PlaceDto) {
    await this.feedback.opened(dto.page).catch(() => undefined);
  }
}

/** For the person who runs CarHub. */
@Controller('saas-admin')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ROOT_ADMIN')
export class AdminFeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get('feedback')
  list() {
    return this.feedback.list();
  }

  @Post('feedback/:id/read')
  read(@Param('id') id: string) {
    return this.feedback.read(id);
  }

  @Get('usage')
  usage() {
    return this.feedback.usage();
  }
}
