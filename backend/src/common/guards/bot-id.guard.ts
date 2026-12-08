import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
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
  private readonly logger = new Logger(BotIdGuard.name);

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (process.env.BOTID_ENFORCE !== 'true') {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    try {
      const verification = await checkBotId({
        advancedOptions: {
          headers: request.headers,
          // Outside Next.js the platform does not inject the OIDC header
          // into the request; pass the deployment's OIDC token explicitly
          // (auto-provisioned on Vercel when OIDC is enabled for the project).
          vercelOidcToken: process.env.VERCEL_OIDC_TOKEN,
        },
      });

      if (verification.isBot) {
        throw new ForbiddenException('Access denied');
      }
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }
      // Verification infrastructure failure must never lock out real users
      // (observed 2026-12-08: missing OIDC token threw and 500'd every
      // guarded endpoint). Fail open with an error log; throttling and
      // the underlying auth checks still apply.
      this.logger.error(
        `BotID verification failed, allowing request: ${(error as Error).message}`,
      );
    }

    return true;
  }
}
