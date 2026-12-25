import { Controller, ForbiddenException, Get, Headers } from '@nestjs/common';
import { BackupService } from '../safety/backup.service';
import { ErrorsService } from '../safety/errors.service';
import { AutomationsService } from './automations.service';

/** The hosting calls this every morning (see `crons` in vercel.json). */
@Controller('cron')
export class CronController {
  constructor(
    private readonly automations: AutomationsService,
    private readonly backups: BackupService,
    private readonly errors: ErrorsService,
  ) {}

  @Get('daily')
  async daily(@Headers('authorization') authorization?: string, @Headers('user-agent') agent = '') {
    const secret = process.env.CRON_SECRET;
    if (secret ? authorization !== `Bearer ${secret}` : !agent.startsWith('vercel-cron')) {
      throw new ForbiddenException();
    }
    // First the copy: what comes after changes data.
    const copy = await this.backups.nightly();
    const done = await this.automations.daily();
    await this.errors.tidy();
    const pages = await this.errors.morning();
    return { ...done, copy: copy?.name ?? null, pages };
  }
}
