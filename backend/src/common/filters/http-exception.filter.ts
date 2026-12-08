import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { RequestWithId } from '../middleware/request-id.middleware';
import { captureException } from '../sentry/sentry';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  // The capture port is injectable for tests; production wiring in
  // main.ts relies on the default `common/sentry` port, which is a
  // no-op until a valid SENTRY_DSN is configured.
  constructor(
    private readonly captureError: typeof captureException = captureException,
  ) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : { message: 'Internal server error', statusCode: 500 };

    // Express `path` excludes the query string. This prevents sensitive query
    // parameters (for example temporary access/bypass tokens) from leaking into
    // structured logs or being reflected back in error responses.
    const safePath = request.path;

    // Structured object (not a hand-stringified line): the structured
    // logger emits it as one JSON record, injecting requestId/traceparent
    // from the request context when present and scrubbing the stack at the
    // logger boundary. `error` stays the error *name* only, as before;
    // `requestId` is included explicitly so the field is present even if
    // this filter runs outside the ALS scope.
    this.logger.error(
      {
        event: 'http_exception',
        requestId: request.requestId,
        method: request.method,
        path: safePath,
        statusCode: status,
        error: exception instanceof Error ? exception.name : 'UnknownError',
      },
      exception instanceof Error ? exception.stack : undefined,
    );

    // Error tracking (P1-06 Slice 2): report 5xx only — handled 4xx are
    // expected client errors (design §4.2 sampling: 100% of unhandled
    // 5xx, 0% of handled 4xx). The port scrubs the error and attaches
    // only allowlisted context (source/status/method/query-free path/
    // requestId); no request body, headers or secrets are passed here.
    // It is a no-op while no valid SENTRY_DSN is configured.
    if (status >= 500) {
      this.captureError(exception, {
        source: 'http_exception',
        requestId: request.requestId,
        statusCode: status,
        method: request.method,
        path: safePath,
      });
    }

    response.status(status).json({
      ...(typeof message === 'object' ? message : { message }),
      timestamp: new Date().toISOString(),
      path: safePath,
      requestId: request.requestId,
    });
  }
}
