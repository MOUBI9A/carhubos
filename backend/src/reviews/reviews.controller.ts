import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireCapabilities } from '../common/decorators/require-capabilities.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { ReviewsService } from './reviews.service';

class AskDto {
  @IsString() @IsNotEmpty() @MaxLength(60) bookingId!: string;
}
class ReplyDto {
  @IsString() @MaxLength(600) reply!: string;
}
class AnswerDto {
  @IsInt() @Min(1) @Max(5) rating!: number;
  @IsOptional() @IsString() @MaxLength(600) comment?: string;
}
class HideDto {
  @IsBoolean() hidden!: boolean;
}

@Controller('reviews')
@UseGuards(AuthGuard, CapabilitiesGuard)
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @RequireCapabilities('customer.view')
  mine(@CurrentUser() user: { agencyId: string }) {
    return this.reviews.mine(user.agencyId);
  }

  @Post('ask')
  @HttpCode(200)
  @RequireCapabilities('booking.return')
  ask(@CurrentUser() user: { agencyId: string }, @Body() dto: AskDto) {
    return this.reviews.ask(user.agencyId, dto.bookingId);
  }

  @Patch(':id')
  @RequireCapabilities('settings.manage')
  reply(@CurrentUser() user: { agencyId: string }, @Param('id') id: string, @Body() dto: ReplyDto) {
    return this.reviews.reply(user.agencyId, id, dto.reply);
  }
}

/** The long random link is the key: only the client of that booking has it. */
@Controller('public/reviews')
export class PublicReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  read(@Param('token') token: string) {
    return this.reviews.byLink(token);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':token')
  @HttpCode(200)
  answer(@Param('token') token: string, @Body() dto: AnswerDto) {
    return this.reviews.answer(token, dto.rating, dto.comment);
  }
}

@Controller('saas-admin/reviews')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ROOT_ADMIN')
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  all() {
    return this.reviews.all();
  }
  @Patch(':id')
  hide(@Param('id') id: string, @Body() dto: HideDto) {
    return this.reviews.hide(id, dto.hidden);
  }
}
