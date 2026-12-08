import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { checkBotId } from 'botid/server';

/**
 * Vercel BotID verification for the public POST endpoints that the
 * frontend protects via initBotId() (frontend instrumentation-client.ts):
 * auth entry points, portal invite claim, public estimate approval.
 *
 * Enforcement is opt-in via BOTID_ENFORCE=true so non-Vercel environments
 * (local dev, Azure staging API calls) keep working untouched; the Vercel
 * backend service sets it for preview/production. Local development also
 * bypasses inside checkBotId() itself (BotID developmentOptions default:
 * NODE_ENV !== 'production' is treated as development).
 */
@Injectable()
export class BotIdGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (process.env.BOTID_ENFORCE !== 'true') {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const verification = await checkBotId({
      advancedOptions: { headers: request.headers },
    });

    if (verification.isBot) {
      throw new ForbiddenException('Access denied');
    }

    return true;
  }
}
