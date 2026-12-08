import { AsyncLocalStorage } from 'async_hooks';

/**
 * Correlation context propagated across one HTTP request (P1-06 Slice 1).
 *
 * `requestId` continues the existing `x-request-id` semantics from
 * `request-id.middleware.ts`; `traceparent`/`tracestate` are carried through
 * verbatim (bounded) when the caller supplied them, so service/filter logs
 * can be joined to a distributed trace without inventing a second ID system.
 * The automotive telemetry interceptor keeps its own span handling; this
 * store is the shared carrier the structured logger reads from.
 */
export interface RequestLogContext {
  requestId?: string;
  traceparent?: string;
  tracestate?: string;
}

const requestContextStorage = new AsyncLocalStorage<RequestLogContext>();

/** Run `fn` (and everything it spawns) with the given correlation context. */
export function runWithRequestContext<T>(
  context: RequestLogContext,
  fn: () => T,
): T {
  return requestContextStorage.run({ ...context }, fn);
}

/** The correlation context active on this async chain, if any. */
export function getRequestContext(): RequestLogContext | undefined {
  return requestContextStorage.getStore();
}

export function getRequestId(): string | undefined {
  return requestContextStorage.getStore()?.requestId;
}

function pickHeader(
  req: {
    header?: (name: string) => string | undefined;
    headers?: Record<string, string | string[] | undefined>;
  },
  name: string,
  maxLength: number,
): string | undefined {
  let value: string | undefined;
  if (typeof req.header === 'function') {
    value = req.header(name);
  } else if (req.headers) {
    const raw = req.headers[name.toLowerCase()];
    value = Array.isArray(raw) ? raw[0] : raw;
  }
  const trimmed = value?.trim();
  return trimmed && trimmed.length <= maxLength ? trimmed : undefined;
}

/**
 * Build the log context for an incoming request. Header values are bounded
 * (512 chars) so an oversized/attacker-controlled header cannot bloat every
 * log line emitted for the request.
 */
export function requestContextFromRequest(req: {
  requestId?: string;
  header?: (name: string) => string | undefined;
  headers?: Record<string, string | string[] | undefined>;
}): RequestLogContext {
  return {
    requestId: req.requestId,
    traceparent: pickHeader(req, 'traceparent', 512),
    tracestate: pickHeader(req, 'tracestate', 512),
  };
}
