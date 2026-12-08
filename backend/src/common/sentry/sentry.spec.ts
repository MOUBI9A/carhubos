import * as Sentry from '@sentry/node';
import {
  captureException,
  flushErrorTracking,
  initErrorTracking,
  isErrorTrackingEnabled,
  isValidSentryDsn,
  resetErrorTrackingForTests,
  scrubSentryEvent,
} from './sentry';

jest.mock('@sentry/node', () => ({
  init: jest.fn(),
  captureException: jest.fn(),
  withScope: jest.fn(),
  flush: jest.fn().mockResolvedValue(true),
}));

const mockedSentry = Sentry as unknown as {
  init: jest.Mock;
  captureException: jest.Mock;
  withScope: jest.Mock;
  flush: jest.Mock;
};

const VALID_DSN = 'https://publickey123@o123.ingest.sentry.io/4567890';
const PHONE = '+212' + '612345678';

function makeScope() {
  return {
    setTag: jest.fn(),
    setExtra: jest.fn(),
    setUser: jest.fn(),
  };
}

interface MockScope {
  setTag: jest.Mock;
  setExtra: jest.Mock;
  setUser: jest.Mock;
}

describe('sentry error tracking (P1-06 Slice 2)', () => {
  let scope: MockScope;

  beforeEach(() => {
    jest.clearAllMocks();
    resetErrorTrackingForTests();
    scope = makeScope();
    mockedSentry.withScope.mockImplementation(
      (callback: (scope: MockScope) => void) => callback(scope),
    );
    mockedSentry.flush.mockResolvedValue(true);
  });

  describe('DSN validation', () => {
    it('accepts well-formed Sentry DSNs', () => {
      expect(isValidSentryDsn(VALID_DSN)).toBe(true);
      expect(isValidSentryDsn(`${VALID_DSN}/`)).toBe(true);
      expect(isValidSentryDsn('http://publickey123@example.com/42')).toBe(true);
    });

    it.each([
      ['unset', ''],
      ['whitespace', '   '],
      ['not a url', 'not-a-sentry-dsn'],
      ['no public key or project', 'https://example.com/'],
      ['non-numeric project id', 'https://key123@example.com/abc'],
      ['missing project id', 'https://key123@example.com/'],
      ['wrong scheme', 'ftp://key123@example.com/123'],
      ['query string', 'https://key123@example.com/123?token=abc'],
    ])('rejects %s', (_label, dsn) => {
      expect(isValidSentryDsn(dsn)).toBe(false);
    });

    it('rejects non-string values', () => {
      expect(isValidSentryDsn(undefined)).toBe(false);
      expect(isValidSentryDsn(null)).toBe(false);
      expect(isValidSentryDsn(42)).toBe(false);
    });
  });

  describe('initErrorTracking', () => {
    it('is a full no-op when SENTRY_DSN is unset', async () => {
      expect(initErrorTracking({})).toBe(false);
      expect(isErrorTrackingEnabled()).toBe(false);
      expect(mockedSentry.init).not.toHaveBeenCalled();

      captureException(new Error('boom'));
      await flushErrorTracking();
      expect(mockedSentry.captureException).not.toHaveBeenCalled();
      expect(mockedSentry.withScope).not.toHaveBeenCalled();
      expect(mockedSentry.flush).not.toHaveBeenCalled();
    });

    it('is a full no-op when SENTRY_DSN is invalid', () => {
      expect(
        initErrorTracking({ SENTRY_DSN: 'https://example.com/nope' }),
      ).toBe(false);
      expect(mockedSentry.init).not.toHaveBeenCalled();
      captureException(new Error('boom'));
      expect(mockedSentry.captureException).not.toHaveBeenCalled();
    });

    it('honours the ERROR_TRACKING_ENABLED=false kill switch', () => {
      expect(
        initErrorTracking({
          SENTRY_DSN: VALID_DSN,
          ERROR_TRACKING_ENABLED: 'false',
        }),
      ).toBe(false);
      expect(mockedSentry.init).not.toHaveBeenCalled();
    });

    it('initialises with a valid DSN and privacy-safe defaults', () => {
      expect(initErrorTracking({ SENTRY_DSN: ` ${VALID_DSN} ` })).toBe(true);
      expect(isErrorTrackingEnabled()).toBe(true);
      expect(mockedSentry.init).toHaveBeenCalledTimes(1);

      const options = mockedSentry.init.mock.calls[0][0];
      expect(options).toEqual(
        expect.objectContaining({
          dsn: VALID_DSN,
          enabled: true,
          sendDefaultPii: false,
          includeServerName: false,
          tracesSampleRate: 0,
        }),
      );
      // No replay (or any explicit) integrations are added by this slice.
      expect(options.integrations).toBeUndefined();
      expect(typeof options.beforeSend).toBe('function');
    });

    it('is idempotent across repeated init calls', () => {
      expect(initErrorTracking({ SENTRY_DSN: VALID_DSN })).toBe(true);
      expect(initErrorTracking({ SENTRY_DSN: VALID_DSN })).toBe(true);
      expect(mockedSentry.init).toHaveBeenCalledTimes(1);
    });
  });

  describe('captureException port', () => {
    beforeEach(() => {
      expect(initErrorTracking({ SENTRY_DSN: VALID_DSN })).toBe(true);
    });

    it('captures a scrubbed error with allowlisted context only', () => {
      const error = new Error(
        `db failed for victim@example.com phone ${PHONE} plate 1234 AB 56 ` +
          'Bearer abcdefghijtoken SECRET-999-MA',
      );
      error.stack = `Error: ${error.message}\n    at x (agency-secret/uuid-passport.pdf:1:1)`;

      captureException(error, {
        source: 'http_exception',
        requestId: 'req-500',
        statusCode: 500,
        method: 'POST',
        path: '/api/bookings?token=supersecret123',
      });

      expect(mockedSentry.captureException).toHaveBeenCalledTimes(1);
      const reported = mockedSentry.captureException.mock.calls[0][0] as Error;
      expect(reported).toBeInstanceOf(Error);
      expect(reported.name).toBe('Error');
      const serialized = `${reported.message}\n${reported.stack ?? ''}`;
      for (const raw of [
        'victim@example.com',
        '612345678',
        '1234 AB 56',
        'SECRET-999-MA',
        'abcdefghijtoken',
        'agency-secret',
        'passport',
      ]) {
        expect(serialized).not.toContain(raw);
      }

      expect(scope.setTag).toHaveBeenCalledWith('source', 'http_exception');
      expect(scope.setTag).toHaveBeenCalledWith('statusCode', '500');
      expect(scope.setTag).toHaveBeenCalledWith('method', 'POST');
      expect(scope.setExtra).toHaveBeenCalledWith('path', '/api/bookings');
      expect(scope.setExtra).toHaveBeenCalledWith('requestId', 'req-500');
      expect(scope.setUser).not.toHaveBeenCalled();
    });

    it('scrubs non-Error throwables into a generic reported error', () => {
      captureException(`string failure for victim@example.com ${PHONE}`, {
        source: 'bootstrap',
      });

      const reported = mockedSentry.captureException.mock.calls[0][0] as Error;
      expect(reported.message).not.toContain('victim@example.com');
      expect(reported.message).not.toContain('612345678');
      expect(scope.setTag).toHaveBeenCalledWith('source', 'bootstrap');
    });

    it('never throws into the caller, even if the SDK fails', () => {
      mockedSentry.withScope.mockImplementation(() => {
        throw new Error('sdk exploded');
      });
      expect(() => captureException(new Error('boom'))).not.toThrow();
    });

    it('flushes through the SDK when enabled', async () => {
      await flushErrorTracking(1234);
      expect(mockedSentry.flush).toHaveBeenCalledWith(1234);
    });
  });

  describe('scrubSentryEvent (beforeSend)', () => {
    const dirtyEvent = () =>
      ({
        event_id: 'abc',
        server_name: 'prod-host-01',
        exception: {
          values: [
            {
              type: 'Error',
              value:
                `failed for victim@example.com phone ${PHONE} plate 1234 AB 56 ` +
                'Bearer abcdefghijtoken at agency-secret/uuid-passport.pdf',
              stacktrace: {
                frames: [
                  {
                    filename: '/var/task/src/vault/vault.service.ts',
                    abs_path: '/var/task/src/vault/vault.service.ts',
                    lineno: 42,
                  },
                ],
              },
            },
          ],
        },
        request: {
          url: 'https://user:pass@api.example.com/api/bookings?token=supersecret123',
          method: 'POST',
          headers: {
            authorization: 'Bearer header-secret-token',
            cookie: 'session=cookie-secret-value',
          },
          cookies: { session: 'cookie-secret-value' },
          data: { email: 'victim@example.com', password: 'hunter2secret' },
          query_string: 'token=supersecret123',
          env: { AUTHORIZATION: 'Bearer header-secret-token' },
        },
        user: {
          id: 'user-1',
          email: 'victim@example.com',
          username: 'victim',
          ip_address: '203.0.113.7',
        },
        breadcrumbs: [
          {
            message: `mail victim@example.com plate SECRET-999-MA ${PHONE}`,
            data: {
              authorization: 'Bearer breadcrumb-secret',
              note: `call ${PHONE} about booking`,
            },
          },
        ],
        extra: {
          email: 'victim@example.com',
          phone: PHONE,
          licensePlate: 'SECRET-999-MA',
          storagePath: 'agency-secret/uuid-passport.pdf',
          apiKey: 'raw-api-key-value',
          path: '/vault-files/agency-secret/uuid-passport.pdf',
          nested: {
            password: 'hunter2secret',
            refreshToken: 'raw-refresh-token',
            note: 'contact victim@example.com',
          },
        },
        tags: { email: 'victim@example.com', route: '/api/bookings' },
      }) as never;

    it('strips emails, phones, plates, tokens, auth/cookie data and storage paths', () => {
      const scrubbed = scrubSentryEvent(dirtyEvent());
      const json = JSON.stringify(scrubbed);

      for (const raw of [
        'victim@example.com',
        '612345678',
        'SECRET-999-MA',
        '1234 AB 56',
        'supersecret123',
        'abcdefghijtoken',
        'header-secret-token',
        'cookie-secret-value',
        'hunter2secret',
        'breadcrumb-secret',
        'agency-secret',
        'passport',
        'raw-api-key-value',
        'raw-refresh-token',
        'user:pass@',
        '/var/task/src',
        '203.0.113.7',
        'prod-host-01',
      ]) {
        expect(json).not.toContain(raw);
      }
    });

    it('keeps a diagnosable, query-free request shape and drops user/server_name', () => {
      const scrubbed = scrubSentryEvent(dirtyEvent()) as Record<string, any>;

      expect(scrubbed.request.url).toBe('https://api.example.com');
      expect(scrubbed.request.method).toBe('POST');
      expect(scrubbed.request).not.toHaveProperty('headers');
      expect(scrubbed.request).not.toHaveProperty('cookies');
      expect(scrubbed.request).not.toHaveProperty('data');
      expect(scrubbed.request).not.toHaveProperty('env');
      expect(scrubbed.request).not.toHaveProperty('query_string');
      expect(scrubbed).not.toHaveProperty('user');
      expect(scrubbed).not.toHaveProperty('server_name');
      // Correlation/operational fields survive.
      expect(scrubbed.tags.route).toBe('/api/bookings');
      expect(scrubbed.breadcrumbs[0].data.note).toContain('[redacted-phone]');
      expect(scrubbed.exception.values[0].stacktrace.frames[0].filename).toBe(
        'vault.service.ts',
      );
      expect(
        scrubbed.exception.values[0].stacktrace.frames[0].abs_path,
      ).toContain('[redacted-storage-path]');
    });

    it('wires the same scrubber as beforeSend on init', () => {
      expect(initErrorTracking({ SENTRY_DSN: VALID_DSN })).toBe(true);
      const options = mockedSentry.init.mock.calls[0][0];
      const scrubbed = options.beforeSend(dirtyEvent(), {});
      expect(JSON.stringify(scrubbed)).not.toContain('victim@example.com');
      expect(JSON.stringify(scrubbed)).not.toContain('supersecret123');
    });
  });
});
