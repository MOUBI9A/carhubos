import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { safePath } from '../redaction';
import type { ErrorsService } from '../../safety/errors.service';
import { RequestWithId } from '../middleware/request-id.middleware';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  constructor(private readonly errors?: ErrorsService) {}

  async catch(exception: unknown, host: ArgumentsHost) {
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
    const path = safePath(request.path);

    const line = JSON.stringify({ event: 'http_exception', requestId: request.requestId, method: request.method, path, statusCode: status, error: exception instanceof Error ? exception.name : 'UnknownError' });
    // A wrong password or a page that does not exist is not a failure of the server.
    if (status < 500) this.logger.warn(line);
    else this.logger.error(line, exception instanceof Error ? exception.stack : undefined);

    // The server failed, not the person: remember it and tell the CarHub team.
    // Before the answer, because the hosting may stop the server right after it.
    if (status >= 500 && this.errors) {
      const place = `${request.method} ${request.route?.path ?? 'unknown address'}`;
      await Promise.race([this.errors.note(this.errors.fromError(place, exception)), new Promise((go) => setTimeout(go, 1500))]);
    }

    if (response.headersSent) return;
    response.status(status).json({
      ...(typeof message === 'object' ? message : { message }),
      timestamp: new Date().toISOString(),
      path,
      requestId: request.requestId,
    });
  }
}
