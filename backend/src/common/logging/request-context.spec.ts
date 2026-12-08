import {
  getRequestContext,
  getRequestId,
  requestContextFromRequest,
  runWithRequestContext,
} from './request-context';

describe('request-context (AsyncLocalStorage)', () => {
  it('is undefined outside any scope', () => {
    expect(getRequestContext()).toBeUndefined();
    expect(getRequestId()).toBeUndefined();
  });

  it('returns the callback result and restores the outer context after nesting', () => {
    const result = runWithRequestContext({ requestId: 'outer' }, () => {
      expect(getRequestId()).toBe('outer');
      const inner = runWithRequestContext({ requestId: 'inner' }, () =>
        getRequestId(),
      );
      expect(inner).toBe('inner');
      expect(getRequestId()).toBe('outer');
      return 'done';
    });

    expect(result).toBe('done');
    expect(getRequestId()).toBeUndefined();
  });

  it('propagates across await boundaries', async () => {
    await runWithRequestContext({ requestId: 'async-1' }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      expect(getRequestId()).toBe('async-1');
    });
  });

  describe('requestContextFromRequest', () => {
    it('reads headers via req.header() when available', () => {
      const headers: Record<string, string> = {
        traceparent: '00-aaa-bbb-01',
        tracestate: 'vendor=x',
      };
      const req = {
        requestId: 'req-x',
        header: (name: string) => headers[name.toLowerCase()],
      };

      expect(requestContextFromRequest(req)).toEqual({
        requestId: 'req-x',
        traceparent: '00-aaa-bbb-01',
        tracestate: 'vendor=x',
      });
    });

    it('falls back to req.headers (incl. array values) without header()', () => {
      const req = {
        requestId: undefined,
        headers: { traceparent: ['00-aaa-bbb-01'], tracestate: 'v=1' },
      };

      expect(requestContextFromRequest(req)).toEqual({
        requestId: undefined,
        traceparent: '00-aaa-bbb-01',
        tracestate: 'v=1',
      });
    });

    it('bounds oversized header values instead of copying them into every log line', () => {
      const req = {
        requestId: 'req-x',
        headers: { traceparent: 'x'.repeat(513), tracestate: 'ok' },
      };

      const context = requestContextFromRequest(req);
      expect(context.traceparent).toBeUndefined();
      expect(context.tracestate).toBe('ok');
    });
  });
});
