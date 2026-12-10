import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { DecimalToNumberInterceptor } from './common/interceptors/decimal-to-number.interceptor';
import { AutomotiveTelemetryService } from './common/telemetry/automotive-telemetry.service';
import { AutomotiveTelemetryInterceptor } from './common/telemetry/automotive-telemetry.interceptor';
import {
  requestIdMiddleware,
  RequestWithId,
} from './common/middleware/request-id.middleware';
import {
  createStructuredLogger,
  StructuredLoggerService,
} from './common/logging/structured-logger.service';
import {
  getRequestContext,
  requestContextFromRequest,
  runWithRequestContext,
} from './common/logging/request-context';
import {
  captureException,
  flushErrorTracking,
  initErrorTracking,
} from './common/sentry/sentry';

let bootstrapLogger: StructuredLoggerService | undefined;

async function bootstrap() {
  // Error tracking (P1-06 Slice 2): initialise before anything that can
  // fail so the bootstrap fatal path below is captured too. This is a
  // full no-op while SENTRY_DSN is unset/invalid.
  initErrorTracking();

  // Zero-dependency structured logger (P1-06 Slice 1): JSON lines in
  // production (`LOG_FORMAT=json`, or NODE_ENV=production), plain text
  // locally. Passed via NestFactory options so Nest's Logger override
  // routes every `new Logger(...)` call site through it.
  const structuredLogger = createStructuredLogger();
  bootstrapLogger = structuredLogger;
  // rawBody: true captures the raw request body (req.rawBody) alongside the
  // normal parsed body — required to verify payment-gateway webhook signatures
  // (e.g. Stripe). Additive: existing @Body() parsing is unaffected.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    logger: structuredLogger,
  });
  const requestLogger = new Logger('HTTP');

  app.use(helmet());
  app.use(compression());
  app.use(cookieParser());
  app.use(requestIdMiddleware);
  app.use((req: RequestWithId, res, next) => {
    const startedAt = Date.now();
    // Capture the correlation context now (this middleware runs inside
    // requestIdMiddleware's scope) so the `finish` log line — emitted after
    // the response, outside the original call stack — still carries it.
    const logContext = getRequestContext() ?? requestContextFromRequest(req);
    res.on('finish', () => {
      runWithRequestContext(logContext, () => {
        requestLogger.log({
          event: 'http_request',
          requestId: req.requestId,
          method: req.method,
          // Express `path` intentionally excludes the query string. Query
          // parameters can contain credentials/tokens (for example Vercel's
          // `_vercel_share` bypass token) and must never be copied into logs.
          path: req.path,
          statusCode: res.statusCode,
          durationMs: Date.now() - startedAt,
        });
      });
    });
    next();
  });
  app.useGlobalFilters(new AllExceptionsFilter());
  // Serialise Prisma.Decimal money fields as JS numbers (preserve API contract).
  const automotiveTelemetry = new AutomotiveTelemetryService();
  app.useGlobalInterceptors(
    new DecimalToNumberInterceptor(),
    new AutomotiveTelemetryInterceptor(automotiveTelemetry),
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableCors({
    origin: process.env.ALLOWED_ORIGINS?.split(',') || [
      'http://localhost:3000',
      'http://localhost:3002',
    ],
    credentials: true,
  });
  app.setGlobalPrefix('api');
  // P1-07: behind a trusted ingress, honour X-Forwarded-For so rate-limit keys
  // use the real client IP (not the proxy hop). Trust exactly 1 proxy.
  // Note: `app.set` (not getHttpServer().set) — getHttpServer() returns the
  // raw Node http.Server, which has no `.set` and would throw at boot.
  app.set('trust proxy', 1);

  // Vercel Containers send SIGTERM during scale-down and replacement. Let
  // Nest close providers/connections cleanly instead of looking like a crash.
  app.enableShutdownHooks(['SIGTERM', 'SIGINT']);

  await app.listen(process.env.PORT ?? 5406);
}
bootstrap().catch(async (err) => {
  // Structured fatal line through the same logger (scrubbed, JSON in
  // production) so bootstrap exits — the issue #17 path — are triageable
  // from host logs; console fallback only if the logger was never created.
  if (bootstrapLogger) {
    bootstrapLogger.error('Fatal error during bootstrap', err);
  } else {
    console.error('Fatal error during bootstrap:', err);
  }
  // Error tracking (P1-06 Slice 2): report the fatal bootstrap error and
  // flush before exiting so the event is not lost with the container.
  // Both are no-ops while no valid SENTRY_DSN is configured.
  captureException(err, { source: 'bootstrap' });
  await flushErrorTracking();
  process.exit(1);
});