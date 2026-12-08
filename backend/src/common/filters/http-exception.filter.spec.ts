import { HttpException, Logger } from '@nestjs/common';
import { AllExceptionsFilter } from './http-exception.filter';
import { StructuredLoggerService } from '../logging/structured-logger.service';
import { runWithRequestContext } from '../logging/request-context';

describe('AllExceptionsFilter (structured logging)', () => {
  const lines: string[] = [];
  let filter: AllExceptionsFilter;

  const lastRecord = () => JSON.parse(lines[lines.length - 1]);

  function makeHost(request: Record<string, unknown>) {
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    };
    return { host: host as never, response };
  }

  beforeAll(() => {
    // Route the filter's `new Logger('ExceptionFilter')` through the
    // structured logger, exactly as NestFactory wiring does in main.ts.
    // Jest isolates module state per test file, so no restore is needed.
    const structured = new StructuredLoggerService({
      format: 'json',
      sink: (line) => lines.push(line),
    });
    Logger.overrideLogger(structured);
    filter = new AllExceptionsFilter();
  });

  beforeEach(() => {
    lines.length = 0;
  });

  it('logs http_exception with requestId from the request and keeps the response shape', () => {
    const { host, response } = makeHost({
      requestId: 'req-f1',
      method: 'GET',
      path: '/api/missing',
    });

    filter.catch(new HttpException('Not found', 404), host);

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Not found',
        path: '/api/missing',
        requestId: 'req-f1',
      }),
    );

    const record = lastRecord();
    expect(record.level).toBe('error');
    expect(record.event).toBe('http_exception');
    expect(record.requestId).toBe('req-f1');
    expect(record.method).toBe('GET');
    expect(record.path).toBe('/api/missing');
    expect(record.statusCode).toBe(404);
    expect(record.error).toBe('HttpException');
    expect(record.stack).toContain('HttpException');
  });

  it('falls back to a generic 500 body for unknown errors and scrubs the stack', () => {
    const { host, response } = makeHost({
      requestId: 'req-f2',
      method: 'POST',
      path: '/api/bookings',
    });

    filter.catch(new Error('db exploded for person@example.com'), host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Internal server error',
        statusCode: 500,
        requestId: 'req-f2',
      }),
    );

    const record = lastRecord();
    expect(record.statusCode).toBe(500);
    expect(record.error).toBe('Error');
    expect(record.stack).toContain('db exploded for [redacted]');
    expect(lines[0]).not.toContain('person@example.com');
  });

  it('labels non-Error throwables UnknownError without a stack', () => {
    const { host } = makeHost({
      requestId: 'req-f3',
      method: 'GET',
      path: '/api/x',
    });

    filter.catch('string failure', host);

    const record = lastRecord();
    expect(record.error).toBe('UnknownError');
    expect(record).not.toHaveProperty('stack');
  });

  it('injects requestId from the ALS context when the request object lacks one', () => {
    const { host, response } = makeHost({
      method: 'GET',
      path: '/api/health',
    });

    runWithRequestContext({ requestId: 'als-req-1' }, () =>
      filter.catch(new HttpException('Teapot', 418), host),
    );

    expect(lastRecord().requestId).toBe('als-req-1');
    expect(lastRecord().statusCode).toBe(418);
    // Response body behavior is unchanged (requestId key mirrors the
    // request, here undefined).
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/health' }),
    );
  });

  it('reports unhandled 5xx to the capture port with allowlisted context only', () => {
    const capture = jest.fn();
    const capturingFilter = new AllExceptionsFilter(capture);
    const { host } = makeHost({
      requestId: 'req-500',
      method: 'POST',
      path: '/api/bookings',
      headers: { authorization: 'Bearer super-secret-token' },
      body: { email: 'person@example.com' },
    });

    capturingFilter.catch(new Error('db exploded'), host);

    expect(capture).toHaveBeenCalledTimes(1);
    const [error, context] = capture.mock.calls[0];
    expect(error).toBeInstanceOf(Error);
    expect(context).toEqual({
      source: 'http_exception',
      requestId: 'req-500',
      statusCode: 500,
      method: 'POST',
      path: '/api/bookings',
    });
    // No request body/headers/secrets are forwarded to the tracker.
    const serialized = JSON.stringify(context);
    expect(serialized).not.toContain('super-secret-token');
    expect(serialized).not.toContain('person@example.com');
    expect(serialized).not.toContain('authorization');
  });

  it('does not report handled 4xx exceptions to the capture port', () => {
    const capture = jest.fn();
    const capturingFilter = new AllExceptionsFilter(capture);
    const { host } = makeHost({
      requestId: 'req-404',
      method: 'GET',
      path: '/api/missing',
    });

    capturingFilter.catch(new HttpException('Not found', 404), host);

    expect(capture).not.toHaveBeenCalled();
  });

  it('reports 5xx HttpExceptions (e.g. readiness failures) as well', () => {
    const capture = jest.fn();
    const capturingFilter = new AllExceptionsFilter(capture);
    const { host } = makeHost({
      requestId: 'req-503',
      method: 'GET',
      path: '/api/ready',
    });

    capturingFilter.catch(new HttpException('Service unavailable', 503), host);

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture.mock.calls[0][1].statusCode).toBe(503);
  });
});
