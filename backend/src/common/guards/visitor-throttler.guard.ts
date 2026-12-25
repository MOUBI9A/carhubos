import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { visitorIp } from '../visitor';

/** "100 a minute" means for each visitor, not for all visitors together. */
@Injectable()
export class VisitorThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, unknown>): Promise<string> {
    return Promise.resolve(visitorIp(req as unknown as Request));
  }
}
