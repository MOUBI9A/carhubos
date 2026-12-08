import { Logger } from '@nestjs/common';
import {
  createStructuredLogger,
  resolveLogFormat,
  StructuredLoggerService,
} from './structured-logger.service';
import { runWithRequestContext } from './request-context';

interface CapturedLine {
  line: string;
  stream: 'stdout' | 'stderr';
}

function makeLogger(format: 'json' | 'text' = 'json') {
  const lines: CapturedLine[] = [];
  const logger = new StructuredLoggerService({
    format,
    now: () => new Date('2026-12-08T10:00:00.000Z'),
    sink: (line, stream) => lines.push({ line, stream }),
  });
  const last = () => JSON.parse(lines[lines.length - 1].line);
  return { logger, lines, last };
}

describe('StructuredLoggerService', () => {
  describe('JSON shape', () => {
    it('emits one JSON object per line with timestamp/level/context/message', () => {
      const { logger, lines, last } = makeLogger();

      logger.log('hello', 'BillingService');

      expect(lines).toHaveLength(1);
      expect(lines[0].stream).toBe('stdout');
      expect(last()).toEqual({
        timestamp: '2026-12-08T10:00:00.000Z',
        level: 'log',
        context: 'BillingService',
        message: 'hello',
      });
    });

    it('routes error/fatal to stderr and warn to stdout', () => {
      const { logger, lines } = makeLogger();

      logger.warn('careful', 'Svc');
      logger.error('broken', 'Svc');
      logger.fatal('dead', 'Svc');

      expect(lines.map((l) => l.stream)).toEqual([
        'stdout',
        'stderr',
        'stderr',
      ]);
    });

    it('merges pre-existing JSON-string events (http_request style) into fields', () => {
      const { logger, last } = makeLogger();

      logger.log(
        JSON.stringify({
          event: 'http_request',
          requestId: 'req-42',
          method: 'GET',
          path: '/api/health',
          statusCode: 200,
          durationMs: 3,
        }),
        'HTTP',
      );

      const record = last();
      expect(record.event).toBe('http_request');
      expect(record.message).toBe('http_request');
      expect(record.context).toBe('HTTP');
      expect(record.requestId).toBe('req-42');
      expect(record.method).toBe('GET');
      expect(record.path).toBe('/api/health');
      expect(record.statusCode).toBe(200);
      expect(record.durationMs).toBe(3);
    });

    it('merges object messages and extracts their message field', () => {
      const { logger, last } = makeLogger();

      logger.log({ event: 'thing', message: 'did a thing', count: 2 }, 'Svc');

      const record = last();
      expect(record.message).toBe('did a thing');
      expect(record.event).toBe('thing');
      expect(record.count).toBe(2);
      expect(record).not.toHaveProperty('msg');
    });
  });

  describe('request context propagation (AsyncLocalStorage)', () => {
    it('injects requestId/traceparent/tracestate from the ALS context', async () => {
      const { logger, last } = makeLogger();

      await runWithRequestContext(
        {
          requestId: 'req-1',
          traceparent:
            '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
          tracestate: 'vendor=value',
        },
        async () => {
          await Promise.resolve();
          logger.log('inside request', 'Svc');
        },
      );

      const record = last();
      expect(record.requestId).toBe('req-1');
      expect(record.traceparent).toBe(
        '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      );
      expect(record.tracestate).toBe('vendor=value');
    });

    it('does not leak requestId outside the ALS scope', () => {
      const { logger, last } = makeLogger();

      runWithRequestContext({ requestId: 'req-2' }, () =>
        logger.log('inside', 'Svc'),
      );
      logger.log('outside', 'Svc');

      expect(last()).not.toHaveProperty('requestId');
      expect(last().message).toBe('outside');
    });
  });

  describe('logger-boundary scrubbing', () => {
    it('redacts denylisted keys in object metadata, at any depth', () => {
      const { logger, lines, last } = makeLogger();

      logger.log(
        {
          event: 'login',
          password: 'hunter2',
          nested: {
            apiKey: 'sk-live-secret',
            token: 'abc123',
            email: 'person@example.com',
            note: 'call +212612345678 or person@example.com',
          },
          authorization: 'Bearer xyz',
        },
        'Auth',
      );

      const raw = lines[0].line;
      expect(raw).not.toContain('hunter2');
      expect(raw).not.toContain('sk-live-secret');
      expect(raw).not.toContain('abc123');
      expect(raw).not.toContain('person@example.com');
      expect(raw).not.toContain('+212612345678');
      expect(raw).not.toContain('xyz');

      const record = last();
      expect(record.password).toBe('[redacted]');
      expect(record.nested.apiKey).toBe('[redacted]');
      expect(record.nested.token).toBe('[redacted]');
      expect(record.nested.email).toBe('[redacted]');
      expect(record.nested.note).toBe('call [redacted] or [redacted]');
      expect(record.authorization).toBe('[redacted]');
    });

    it('scrubs secret/PII patterns inside free-text messages', () => {
      const { logger, lines } = makeLogger();

      logger.warn(
        'send to person@example.com, phone 06 61 23 45 67, token=abc123 Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3AAAAA',
        'Svc',
      );

      const raw = lines[0].line;
      expect(raw).not.toContain('person@example.com');
      expect(raw).not.toContain('06 61 23 45 67');
      expect(raw).not.toContain('abc123');
      expect(raw).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9');
      expect(raw).toContain('[redacted]');
    });

    it('scrubs extra metadata params, not just the message', () => {
      const { logger, last } = makeLogger();

      logger.log('meta follows', { secret: 'shh', ok: 1 }, 'Svc');

      const record = last();
      expect(record.meta).toEqual({ secret: '[redacted]', ok: 1 });
    });

    it('redacts estimate approval tokens embedded in request paths', () => {
      const { logger, lines, last } = makeLogger();
      const token = 'abc123def456.ghi789jkl012';

      logger.log(
        { event: 'http_request', path: `/public/estimates/${token}` },
        'HTTP',
      );

      expect(lines[0].line).not.toContain(token);
      expect(last().path).toBe('/public/estimates/[redacted]');
    });
  });

  describe('error serialization', () => {
    it('serializes an Error passed as the message into err{name,message,stack}', () => {
      const { logger, lines, last } = makeLogger();

      logger.error(new Error('boom for person@example.com'), 'Svc');

      expect(lines[0].stream).toBe('stderr');
      const record = last();
      expect(record.level).toBe('error');
      expect(record.message).toBe('boom for [redacted]');
      expect(record.err.name).toBe('Error');
      expect(record.err.message).toBe('boom for [redacted]');
      expect(record.err.stack).toContain('Error: boom for [redacted]');
      expect(lines[0].line).not.toContain('person@example.com');
    });

    it('serializes an Error passed as a parameter (bootstrap style)', () => {
      const { logger, last } = makeLogger();

      logger.error(
        'Fatal error during bootstrap',
        new Error('cannot connect'),
        'Bootstrap',
      );

      const record = last();
      expect(record.message).toBe('Fatal error during bootstrap');
      expect(record.context).toBe('Bootstrap');
      expect(record.err.name).toBe('Error');
      expect(record.err.message).toBe('cannot connect');
    });

    it('keeps a stack string parameter as the stack field', () => {
      const { logger, last } = makeLogger();

      logger.error('failed', 'Error: failed\n    at somewhere', 'Svc');

      const record = last();
      expect(record.context).toBe('Svc');
      expect(record.stack).toContain('at somewhere');
      expect(record).not.toHaveProperty('err');
    });
  });

  describe('circular-safe serialization', () => {
    it('replaces circular references instead of throwing', () => {
      const { logger, lines, last } = makeLogger();
      const circular: Record<string, unknown> = { a: 1 };
      circular.self = circular;

      expect(() => logger.log('circ', circular, 'Svc')).not.toThrow();

      const record = last();
      expect(record.meta).toEqual({ a: 1, self: '[circular]' });
      expect(() => JSON.parse(lines[0].line)).not.toThrow();
    });
  });

  describe('plain-text format', () => {
    it('stays readable locally and still carries context + requestId', () => {
      const { logger, lines } = makeLogger('text');

      runWithRequestContext({ requestId: 'req-9' }, () =>
        logger.log('hello local', 'Svc'),
      );

      const line = lines[0].line;
      expect(line).toContain('LOG');
      expect(line).toContain('[Svc]');
      expect(line).toContain('hello local');
      expect(line).toContain('requestId=req-9');
      expect(() => JSON.parse(line)).toThrow();
    });

    it('still scrubs patterns in text mode', () => {
      const { logger, lines } = makeLogger('text');

      logger.warn('mail person@example.com', 'Svc');

      expect(lines[0].line).not.toContain('person@example.com');
      expect(lines[0].line).toContain('[redacted]');
    });
  });

  describe('levels and format resolution', () => {
    it('honours setLogLevels', () => {
      const { logger, lines } = makeLogger();

      logger.setLogLevels(['error']);
      logger.log('suppressed', 'Svc');
      logger.error('kept', 'Svc');

      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0].line).message).toBe('kept');
    });

    it('resolveLogFormat: LOG_FORMAT wins, production defaults to json, else text', () => {
      expect(resolveLogFormat({ LOG_FORMAT: 'json', NODE_ENV: 'test' })).toBe(
        'json',
      );
      expect(
        resolveLogFormat({ LOG_FORMAT: 'text', NODE_ENV: 'production' }),
      ).toBe('text');
      expect(resolveLogFormat({ NODE_ENV: 'production' })).toBe('json');
      expect(resolveLogFormat({ NODE_ENV: 'development' })).toBe('text');
      expect(resolveLogFormat({})).toBe('text');
    });

    it('createStructuredLogger resolves format from env by default', () => {
      const lines: string[] = [];
      const logger = createStructuredLogger({
        sink: (line) => lines.push(line),
      });
      logger.log('x', 'Svc');
      // Test env has no LOG_FORMAT/NODE_ENV=production, so plain text.
      expect(lines[0]).toContain('x');
      expect(() => JSON.parse(lines[0])).toThrow();
    });
  });

  // Keep last: this mutates Nest's global Logger override (isolated per
  // test file by Jest's module registry).
  it('routes Nest Logger instances through the service after overrideLogger', () => {
    const { logger, last } = makeLogger();
    Logger.overrideLogger(logger);

    const svcLogger = new Logger('IntegrationSvc');
    svcLogger.log('via nest logger');
    expect(last()).toMatchObject({
      level: 'log',
      context: 'IntegrationSvc',
      message: 'via nest logger',
    });

    svcLogger.error('via nest error', 'Error: via nest error\n    at x');
    expect(last()).toMatchObject({
      level: 'error',
      context: 'IntegrationSvc',
      message: 'via nest error',
    });
    expect(last().stack).toContain('at x');
  });
});
