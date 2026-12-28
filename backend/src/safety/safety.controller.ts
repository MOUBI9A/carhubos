import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, Matches, MaxLength } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { BackupService } from './backup.service';
import { clean, ErrorsService } from './errors.service';

class ScreenProblemDto {
  /** Only the path: what comes after "?" can hold a private key. */
  @IsString()
  @MaxLength(300)
  @Matches(/^\/[^?#]*$/)
  place: string;

  @IsString()
  @MaxLength(500)
  message: string;
}

/** Private links end with a long secret; a car or a booking with its number. */
const pattern = (path: string) =>
  clean(path)
    .split('/')
    .map((part, i, all) => (/\d/.test(part) && part.length >= 12) || all[i - 1] === 'sign' || all[i - 1] === 'estimate-approval' ? '…' : part)
    .join('/');

@Controller('public/problems')
export class ScreenProblemsController {
  constructor(private readonly errors: ErrorsService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  @Post()
  async note(@Body() dto: ScreenProblemDto) {
    await this.errors.note({ source: 'SCREEN', place: pattern(dto.place), message: clean(dto.message).slice(0, 300) });
  }
}

/** The health page of the person who runs CarHub. */
@Controller('saas-admin/safety')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ROOT_ADMIN')
export class SafetyController {
  constructor(
    private readonly errors: ErrorsService,
    private readonly backups: BackupService,
  ) {}

  @Get()
  async all() {
    const [problems, backups] = await Promise.all([this.errors.list(), this.backups.list().catch(() => [])]);
    return { problems, backups };
  }

  @Post('problems/:id/solved')
  solved(@Param('id') id: string) {
    return this.errors.solve(id);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('backups')
  make() {
    return this.backups.make();
  }

  @Get('backups/:name/link')
  link(@Param('name') name: string) {
    return this.backups.link(name);
  }
}
