import { Controller, ForbiddenException, Get, Headers } from '@nestjs/common';
import { AutomationsService } from './automations.service';

/** The hosting calls this every morning (see `crons` in vercel.json). */
@Controller('cron')
export class CronController {
  constructor(private readonly automations: AutomationsService) {}

  @Get('daily')
  daily(@Headers('authorization') authorization?: string, @Headers('user-agent') agent = '') {
    const secret = process.env.CRON_SECRET;
    if (secret ? authorization !== `Bearer ${secret}` : !agent.startsWith('vercel-cron')) {
      throw new ForbiddenException();
    }
    return this.automations.daily();
  }
}
