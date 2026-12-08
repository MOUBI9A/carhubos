import type { LoggerService, LogLevel } from '@nestjs/common';
import { getRequestContext } from './request-context';

/**
 * Zero-dependency structured logger (P1-06 Slice 1, PR #61 §4.1 fallback).
 *
 * Implements Nest's `LoggerService` so every existing
 * `new Logger(X.name)` call site keeps working unchanged once this service
 * is passed to `NestFactory.create(..., { logger })`. JSON mode emits one
 * object per line:
 *
 *   { timestamp, level, context, message, requestId, traceparent?,
 *     tracestate?, err?, stack?, ...eventFields, meta? }
 *
 * `requestId`/`traceparent`/`tracestate` are injected from the
 * AsyncLocalStorage request context (see request-context.ts), never
 * interpolated by call sites. `eventFields` come from object messages and
 * from the pre-existing `Logger.log(JSON.stringify({...}))` call sites
 * (http_request / http_exception / telemetry spans), which are parsed and
 * merged so those events keep their exact fields (query-free `path`
 * included) without touching those call sites.
 *
 * Redaction happens here, at the logger boundary, as a safety net behind
 * call-site fixes: denylisted keys (password/token/secret/authorization/
 * email/phone/...) are replaced wherever they appear in log metadata, and
 * email/phone/bearer/JWT/`key=value` secret patterns are scrubbed inside
 * message/error text. This deliberately does NOT replace the Slice 0
 * call-site redaction work (draft PR #64, `common/redaction.ts`); it is a
 * minimal local scrub so a future interpolated secret cannot silently leak.
 */

export type LogFormat = 'json' | 'text';
export type LogStream = 'stdout' | 'stderr';

export interface StructuredLoggerOptions {
  format?: LogFormat;
  sink?: (line: string, stream: LogStream) => void;
  now?: () => Date;
}

export interface SerializedError {
  name: string;
  message: string;
  stack?: string;
}

const REDACTED = '[redacted]';
const MAX_DEPTH = 10;

/**
 * `LOG_FORMAT=json|text` wins; otherwise JSON in production (host captures
 * stdout as lines) and readable plain text locally. Unset outside
 * production therefore preserves the familiar local Nest-style output.
 */
export function resolveLogFormat(
  env: NodeJS.ProcessEnv = process.env,
): LogFormat {
  const value = env.LOG_FORMAT?.trim().toLowerCase();
  if (value === 'json') return 'json';
  if (value === 'text' || value === 'plain') return 'text';
  return env.NODE_ENV === 'production' ? 'json' : 'text';
}

const EXACT_REDACTED_KEYS = new Set([
  'password',
  'passwd',
  'pwd',
  'authorization',
  'cookie',
  'cookies',
  'setcookie',
  'credential',
  'credentials',
  'email',
  'emailaddress',
  'phone',
  'phonenumber',
  'telephone',
  'mobile',
  'mobilenumber',
]);

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (EXACT_REDACTED_KEYS.has(normalized)) return true;
  return (
    normalized.includes('password') ||
    normalized.includes('secret') ||
    normalized.includes('token') ||
    normalized.includes('apikey') ||
    normalized.includes('privatekey')
  );
}

/** Pattern-scrub obvious secrets/PII inside free text. */
export function scrubString(value: string): string {
  return value
    .replace(/(\/estimates\/)[^/\s"'?]+/g, `$1${REDACTED}`)
    .replace(
      /\b(password|passwd|pwd|token|secret|api[_-]?key|authorization|cookie)\b(\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi,
      `$1$2${REDACTED}`,
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+\b/gi, `Bearer ${REDACTED}`)
    .replace(
      /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
      REDACTED,
    )
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, REDACTED)
    .replace(/\+\d{8,15}\b/g, REDACTED)
    .replace(/\b\+?\d{1,3}(?:[\s-]\d{2,4}){2,4}\b/g, REDACTED)
    .replace(/\(\d{3}\)\s*\d{3}[-.]\d{4}\b/g, REDACTED);
}

function scrubValue(value: unknown, seen: Set<object>, depth: number): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (value === null || value === undefined) return value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol') {
    return '[function]';
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return serializeError(value);
  if (typeof value !== 'object') return '[unserializable]';

  if (seen.has(value)) return '[circular]';
  if (depth >= MAX_DEPTH) return '[truncated]';

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => scrubValue(item, seen, depth + 1));
    }
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = isSensitiveKey(key)
        ? REDACTED
        : scrubValue(entry, seen, depth + 1);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

/**
 * Deep-scrub a value for logging: denylisted keys redacted, string patterns
 * scrubbed, circular references replaced, Errors serialized. Never throws
 * on circular input.
 */
export function scrubForLog(value: unknown): unknown {
  return scrubValue(value, new Set(), 0);
}

export function serializeError(err: Error): SerializedError {
  const serialized: SerializedError = {
    name: err.name || 'Error',
    message: scrubString(err.message ?? ''),
  };
  if (err.stack) serialized.stack = scrubString(err.stack);
  return serialized;
}

function scalarToString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return value.toString();
  }
  return '';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Error) &&
    !(value instanceof Date)
  );
}

interface ParsedParams {
  context?: string;
  stack?: string;
  err?: SerializedError;
  meta: unknown[];
}

/**
 * Split Nest's `(message, ...optionalParams)` forwarding. `Logger` instances
 * append their context name as the last string parameter (and, for
 * `error()`, the stack string before it); direct callers follow the same
 * convention, mirroring Nest's own ConsoleLogger.
 */
function parseOptionalParams(
  level: LogLevel,
  optionalParams: unknown[],
): ParsedParams {
  const params = [...optionalParams];
  let context: string | undefined;
  if (params.length > 0 && typeof params[params.length - 1] === 'string') {
    context = params.pop() as string;
  }

  let stack: string | undefined;
  let err: SerializedError | undefined;
  const meta: unknown[] = [];
  params.forEach((param, index) => {
    if (param instanceof Error) {
      err ??= serializeError(param);
    } else if (
      level === 'error' &&
      index === 0 &&
      typeof param === 'string' &&
      param !== undefined
    ) {
      stack = param;
    } else if (param !== undefined) {
      meta.push(param);
    }
  });
  return { context, stack, err, meta };
}

export class StructuredLoggerService implements LoggerService {
  private readonly format: LogFormat;
  private readonly sink: (line: string, stream: LogStream) => void;
  private readonly now: () => Date;
  private levels: Set<LogLevel> | undefined;

  constructor(options: StructuredLoggerOptions = {}) {
    this.format = options.format ?? resolveLogFormat();
    this.now = options.now ?? (() => new Date());
    this.sink =
      options.sink ??
      ((line, stream) => {
        if (stream === 'stderr') process.stderr.write(`${line}\n`);
        else process.stdout.write(`${line}\n`);
      });
  }

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.writeRecord('log', message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.writeRecord('error', message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.writeRecord('warn', message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.writeRecord('debug', message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.writeRecord('verbose', message, optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.writeRecord('fatal', message, optionalParams);
  }

  setLogLevels(levels: LogLevel[]): void {
    this.levels = new Set(levels);
  }

  private writeRecord(
    level: LogLevel,
    message: unknown,
    optionalParams: unknown[],
  ): void {
    if (this.levels && !this.levels.has(level)) return;
    try {
      const record = this.buildRecord(level, message, optionalParams);
      const stream: LogStream =
        level === 'error' || level === 'fatal' ? 'stderr' : 'stdout';
      const line =
        this.format === 'json'
          ? safeStringify(record)
          : this.formatText(record);
      this.sink(line, stream);
    } catch {
      // A logger must never throw into application code.
      try {
        process.stderr.write('[logger failed to emit a log record]\n');
      } catch {
        // Nothing left to fall back to.
      }
    }
  }

  private buildRecord(
    level: LogLevel,
    message: unknown,
    optionalParams: unknown[],
  ): Record<string, unknown> {
    const {
      context,
      stack,
      err: paramErr,
      meta,
    } = parseOptionalParams(level, optionalParams);
    const extraMeta = [...meta];
    let err = paramErr;
    let messageText = '';
    let merged: Record<string, unknown> = {};

    if (message instanceof Error) {
      err ??= serializeError(message);
      messageText = scrubString(message.message ?? '');
    } else if (typeof message === 'string') {
      const parsed = tryParseJsonObject(message);
      if (parsed) {
        const scrubbed = scrubForLog(parsed) as Record<string, unknown>;
        const extracted =
          typeof scrubbed.message === 'string'
            ? scrubbed.message
            : typeof scrubbed.msg === 'string'
              ? scrubbed.msg
              : typeof scrubbed.event === 'string'
                ? scrubbed.event
                : '';
        messageText = extracted;
        merged = scrubbed;
      } else {
        messageText = scrubString(message);
      }
    } else if (isPlainObject(message)) {
      const scrubbed = scrubForLog(message) as Record<string, unknown>;
      if (typeof scrubbed.message === 'string') {
        messageText = scrubbed.message;
      } else if (typeof scrubbed.msg === 'string') {
        messageText = scrubbed.msg;
      }
      merged = scrubbed;
    } else if (Array.isArray(message)) {
      extraMeta.unshift(message);
    } else if (message !== undefined && message !== null) {
      messageText = scrubString(scalarToString(message));
    }

    const ctx = getRequestContext();
    const record: Record<string, unknown> = {
      timestamp: this.now().toISOString(),
      level,
      ...(context ? { context } : {}),
      message: messageText,
      ...(ctx?.requestId ? { requestId: ctx.requestId } : {}),
      ...(ctx?.traceparent ? { traceparent: ctx.traceparent } : {}),
      ...(ctx?.tracestate ? { tracestate: ctx.tracestate } : {}),
    };
    if (err) record.err = err;
    if (stack) record.stack = scrubString(stack);

    for (const [key, value] of Object.entries(merged)) {
      if (key === 'message' || key === 'msg') continue;
      if (value === undefined) continue;
      // Explicit event fields (e.g. requestId on http_request lines) win
      // over the ALS values above only when actually present.
      record[key] = value;
    }

    const scrubbedMeta = extraMeta
      .map((item) => scrubForLog(item))
      .filter((item) => item !== undefined);
    if (scrubbedMeta.length === 1) record.meta = scrubbedMeta[0];
    else if (scrubbedMeta.length > 1) record.meta = scrubbedMeta;

    return record;
  }

  private formatText(record: Record<string, unknown>): string {
    const timestamp = scalarToString(record.timestamp);
    const level = scalarToString(record.level).toUpperCase();
    const context =
      typeof record.context === 'string' ? ` [${record.context}]` : '';
    const message = scalarToString(record.message);
    const head = `${timestamp} ${level}${context} ${message}`.trimEnd();
    const correlation = [
      record.requestId ? `requestId=${scalarToString(record.requestId)}` : '',
      record.traceparent
        ? `traceparent=${scalarToString(record.traceparent)}`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    const { stack, ...rest } = record;
    const extras: Record<string, unknown> = { ...rest };
    delete extras.timestamp;
    delete extras.level;
    delete extras.context;
    delete extras.message;
    delete extras.requestId;
    delete extras.traceparent;
    delete extras.tracestate;
    const extraText = Object.keys(extras).length ? safeStringify(extras) : '';
    const parts = [head, correlation, extraText].filter(Boolean);
    const line = parts.join(' ');
    return typeof stack === 'string' && stack ? `${line}\n${stack}` : line;
  }
}

function tryParseJsonObject(
  value: string,
): Record<string, unknown> | undefined {
  const trimmed = value.trim();
  if (!trimmed.startsWith('{')) return undefined;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return isPlainObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return JSON.stringify({
      message: '[unserializable log record]',
    });
  }
}

export function createStructuredLogger(
  options: StructuredLoggerOptions = {},
): StructuredLoggerService {
  return new StructuredLoggerService({
    format: resolveLogFormat(),
    ...options,
  });
}
