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

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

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

    response.status(status).json({
      ...(typeof message === 'object' ? message : { message }),
      timestamp: new Date().toISOString(),
      path: safePath,
      requestId: request.requestId,
    });
  }
}
