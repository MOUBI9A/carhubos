import { Controller, ForbiddenException, Get, Headers } from '@nestjs/common';
import { BillingService } from '../billing/billing.service';
import { DomainsService } from '../domains/domains.service';
import { MorningService } from '../push/morning.service';
import { ReviewsService } from '../reviews/reviews.service';
import { BackupService } from '../safety/backup.service';
import { ErrorsService } from '../safety/errors.service';
import { AutomationsService } from './automations.service';

/**
 * Without a secret, a stranger can say they are the hosting. Then the work starts only around its own
 * hour (see `crons` in vercel.json; the hosting may come up to one hour later), so nobody can send the
 * morning messages in the middle of the night.
 */
const HOUR_UTC = 7;
const itsTime = () => process.env.NODE_ENV !== 'production' || [HOUR_UTC, HOUR_UTC + 1].includes(new Date().getUTCHours());

/** The hosting calls this every morning (see `crons` in vercel.json). */
@Controller('cron')
export class CronController {
  constructor(
    private readonly automations: AutomationsService,
    private readonly backups: BackupService,
    private readonly errors: ErrorsService,
    private readonly billing: BillingService,
    private readonly domains: DomainsService,
    private readonly reviews: ReviewsService,
    private readonly morning: MorningService,
  ) {}

  @Get('daily')
  async daily(@Headers('authorization') authorization?: string, @Headers('user-agent') agent = '') {
    const secret = process.env.CRON_SECRET;
    if (secret ? authorization !== `Bearer ${secret}` : !(agent.startsWith('vercel-cron') && itsTime())) {
      throw new ForbiddenException();
    }
    // First the copy: what comes after changes data.
    const copy = await this.backups.nightly();
    const done = await this.automations.daily();
    // One broken part must not stop the others; what went wrong goes to the list of problems.
    const safe = async <T>(place: string, job: () => Promise<T>): Promise<T | null> => {
      try {
        return await job();
      } catch (err) {
        await this.errors.note(this.errors.fromError(place, err));
        return null;
      }
    };
    const plans = await safe('The plans, every morning', () => this.billing.daily());
    const addresses = await safe('The addresses, every morning', () => this.domains.daily());
    const opinions = await safe('Asking clients for their opinion', () => this.reviews.daily());
    // After the late cars are marked late.
    const phones = await safe('The morning alert', () => this.morning.daily());
    await this.errors.tidy();
    const pages = await this.errors.morning();
    return { ...done, copy: copy?.name ?? null, pages, plans, addresses, opinions, phones };
  }
}
