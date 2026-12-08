import { requestIdMiddleware } from './request-id.middleware';
import { getRequestContext } from '../logging/request-context';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function makeReq(headers: Record<string, string> = {}) {
  const lowered: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    lowered[key.toLowerCase()] = value;
  }
  return {
    headers: lowered,
    header: (name: string) => lowered[name.toLowerCase()],
  } as never;
}

function makeRes() {
  return { setHeader: jest.fn() } as never;
}

describe('requestIdMiddleware', () => {
  it('preserves a sane inbound x-request-id and seeds the ALS context', () => {
    const req = makeReq({
      'x-request-id': 'upstream-123',
      traceparent: '00-aaa-bbb-01',
      tracestate: 'vendor=x',
    }) as { requestId?: string; traceparent?: string };
    const res = makeRes() as { setHeader: jest.Mock };
    let inside: ReturnType<typeof getRequestContext>;
    const next = jest.fn(() => {
      inside = getRequestContext();
    });

    requestIdMiddleware(req as never, res as never, next);

    expect(req.requestId).toBe('upstream-123');
    expect(res.setHeader).toHaveBeenCalledWith('x-request-id', 'upstream-123');
    expect(next).toHaveBeenCalledTimes(1);
    expect(inside).toEqual({
      requestId: 'upstream-123',
      traceparent: '00-aaa-bbb-01',
      tracestate: 'vendor=x',
    });
    expect(req.traceparent).toBe('00-aaa-bbb-01');
  });

  it('generates a UUID when no inbound id is present', () => {
    const req = makeReq() as { requestId?: string };
    const res = makeRes() as { setHeader: jest.Mock };

    requestIdMiddleware(req as never, res as never, jest.fn());

    expect(req.requestId).toMatch(UUID_RE);
    expect(res.setHeader).toHaveBeenCalledWith('x-request-id', req.requestId);
  });

  it('replaces an oversized inbound id (>128 chars) with a generated UUID', () => {
    const req = makeReq({ 'x-request-id': 'x'.repeat(129) }) as {
      requestId?: string;
    };
    const res = makeRes();

    requestIdMiddleware(req as never, res, jest.fn());

    expect(req.requestId).toMatch(UUID_RE);
    expect(req.requestId).not.toContain('xxx');
  });

  it('drops oversized traceparent headers from the log context', () => {
    const req = makeReq({ traceparent: 't'.repeat(513) });
    let inside: ReturnType<typeof getRequestContext>;

    requestIdMiddleware(req, makeRes(), () => {
      inside = getRequestContext();
    });

    expect(inside?.traceparent).toBeUndefined();
    expect(inside?.requestId).toMatch(UUID_RE);
  });
});
