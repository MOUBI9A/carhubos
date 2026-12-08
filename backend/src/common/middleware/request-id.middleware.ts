import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import {
  requestContextFromRequest,
  runWithRequestContext,
} from '../logging/request-context';

export type RequestWithId = Request & {
  requestId?: string;
  traceparent?: string;
  tracestate?: string;
};

/**
 * Adds a stable correlation id to every request and response. If an upstream
 * proxy already supplied a sane x-request-id we preserve it so application
 * logs can be joined with edge/load-balancer logs.
 *
 * Also seeds the AsyncLocalStorage request context (P1-06 Slice 1) with the
 * requestId plus any bounded `traceparent`/`tracestate` headers, so service
 * and filter logs emitted downstream — which never see the Express request
 * object — carry the same correlation ids. The `run(...)` scope wraps
 * `next()`, so async work spawned by downstream handlers keeps the context.
 */
export function requestIdMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
) {
  const incoming = req.header('x-request-id')?.trim();
  const requestId =
    incoming && incoming.length <= 128 ? incoming : randomUUID();

  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);

  const context = requestContextFromRequest(req);
  req.traceparent = context.traceparent;
  req.tracestate = context.tracestate;
  runWithRequestContext(context, () => next());
}
