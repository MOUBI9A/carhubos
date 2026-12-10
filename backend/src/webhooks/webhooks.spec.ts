import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { ForbiddenException } from '@nestjs/common';
import {
  SubscribeWebhookDto,
  isBlockedWebhookHost,
} from './dto/subscribe-webhook.dto';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { CapabilitiesGuard } from '../common/guards/capabilities.guard';
import { CAPABILITIES_KEY } from '../common/decorators/require-capabilities.decorator';
import axios from 'axios';

/**
 * Boundary + validation coverage for finding #6 (webhooks SSRF). The
 * webhooks module previously had zero specs. Three things are asserted:
 *   1. the SSRF host denylist rejects loopback / link-local / private ranges;
 *   2. the DTO rejects http://, non-URL strings, internal hosts, and bogus
 *      events, and accepts a real public https URL + a real event;
 *   3. every handler is capability-gated on `settings.manage`, and the real
 *      CapabilitiesGuard 403s a caller (e.g. an AGENT) who lacks it.
 */

async function errorsOn(dto: object, property: string): Promise<boolean> {
  const errors = await validate(dto);
  return errors.some((e) => e.property === property);
}

const VALID = {
  url: 'https://hooks.example.com/incoming',
  event: 'BOOKING_CREATED',
};

describe('isBlockedWebhookHost — SSRF denylist', () => {
  it.each([
    ['127.0.0.1', 'loopback 127.0.0.0/8'],
    ['127.255.255.254', 'loopback 127.0.0.0/8'],
    ['10.0.0.1', 'private 10.0.0.0/8'],
    ['172.16.0.1', 'private 172.16.0.0/12 low edge'],
    ['172.31.255.255', 'private 172.16.0.0/12 high edge'],
    ['192.168.1.1', 'private 192.168.0.0/16'],
    ['169.254.169.254', 'link-local / cloud metadata'],
    ['0.0.0.0', '0.0.0.0/8 this-host'],
    ['localhost', 'hostname loopback'],
    ['api.localhost', '.localhost suffix'],
    ['::1', 'IPv6 loopback'],
    ['fc00::1', 'IPv6 unique-local fc00::/7'],
    ['fe80::1', 'IPv6 link-local fe80::/10'],
    ['999.1.1.1', 'malformed octet'],
  ])('blocks %s (%s)', (host) => {
    expect(isBlockedWebhookHost(host)).toBe(true);
  });

  it.each([
    ['example.com'],
    ['hooks.example.com'],
    ['8.8.8.8'],
    ['172.15.0.1'], // just below the 172.16/12 range
    ['172.32.0.1'], // just above the 172.16/12 range
    ['93.184.216.34'],
  ])('allows public host %s', (host) => {
    expect(isBlockedWebhookHost(host)).toBe(false);
  });
});

describe('SubscribeWebhookDto — validation', () => {
  it('rejects an http:// url (https required)', async () => {
    const dto = plainToInstance(SubscribeWebhookDto, {
      ...VALID,
      url: 'http://hooks.example.com/incoming',
    });
    expect(await errorsOn(dto, 'url')).toBe(true);
  });

  it('rejects a non-URL string', async () => {
    const dto = plainToInstance(SubscribeWebhookDto, {
      ...VALID,
      url: 'not-a-url',
    });
    expect(await errorsOn(dto, 'url')).toBe(true);
  });

  it.each([
    'https://169.254.169.254/latest/meta-data/iam/security-credentials/',
    'https://127.0.0.1/hook',
    'https://localhost/hook',
    'https://10.0.0.5/hook',
    'https://192.168.1.10/hook',
    'https://[::1]/hook',
  ])('rejects the internal/loopback target %s', async (url) => {
    const dto = plainToInstance(SubscribeWebhookDto, { ...VALID, url });
    expect(await errorsOn(dto, 'url')).toBe(true);
  });

  it('rejects an event outside the allowlist', async () => {
    const dto = plainToInstance(SubscribeWebhookDto, {
      ...VALID,
      event: 'ARBITRARY_EVENT',
    });
    expect(await errorsOn(dto, 'event')).toBe(true);
  });

  it('accepts a public https url + a real event with a signing secret', async () => {
    const dto = plainToInstance(SubscribeWebhookDto, {
      url: 'https://hooks.example.com/incoming',
      event: 'BOOKING_STATUS_UPDATED',
      secret: 's3cr3t',
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  // F7: a secret is now REQUIRED — an outbound webhook without one can't be
  // authenticated by its receiver (forged-submission surface), so subscribe
  // must reject it rather than silently shipping unsigned payloads.
  it('rejects a missing secret (F7 — outbound webhook must be signed)', async () => {
    const dto = plainToInstance(SubscribeWebhookDto, {
      url: 'https://hooks.example.com/incoming',
      event: 'BOOKING_STATUS_UPDATED',
      // no secret
    });
    expect(await errorsOn(dto, 'secret')).toBe(true);
  });

  it('rejects an empty secret (Vercel bot — "" must not pass as "required")', async () => {
    const dto = plainToInstance(SubscribeWebhookDto, {
      url: 'https://hooks.example.com/incoming',
      event: 'BOOKING_STATUS_UPDATED',
      secret: '',
    });
    expect(await errorsOn(dto, 'secret')).toBe(true);
  });
});

describe('WebhooksController — capability gating (finding #6)', () => {
  it('gates every handler on settings.manage', () => {
    const proto = WebhooksController.prototype;
    for (const name of ['subscribe', 'findAll', 'unsubscribe'] as const) {
      const handler = Object.getOwnPropertyDescriptor(proto, name)?.value;
      expect(Reflect.getMetadata(CAPABILITIES_KEY, handler)).toEqual([
        'settings.manage',
      ]);
    }
  });

  function makeContext(user: any) {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as any;
  }
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(['settings.manage']),
  } as any;

  it('403s an AGENT whose membership lacks settings.manage', async () => {
    const prisma = {
      agencyMembership: {
        findUnique: jest.fn().mockResolvedValue({
          // AGENT preset — no settings.manage
          capabilities: ['fleet.view', 'booking.create', 'booking.manage'],
        }),
      },
    };
    const guard = new CapabilitiesGuard(reflector, prisma as any);
    await expect(
      guard.canActivate(
        makeContext({ id: 'u-agent', agencyId: 'a1', role: 'AGENT' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows an OWNER whose membership holds settings.manage', async () => {
    const prisma = {
      agencyMembership: {
        findUnique: jest.fn().mockResolvedValue({
          capabilities: ['settings.manage', 'fleet.view'],
        }),
      },
    };
    const guard = new CapabilitiesGuard(reflector, prisma as any);
    await expect(
      guard.canActivate(
        makeContext({ id: 'u-owner', agencyId: 'a1', role: 'OWNER' }),
      ),
    ).resolves.toBe(true);
  });
});

describe('WebhooksService.trigger — exception safety', () => {
  it('swallows a failure loading subscriptions — never rejects', async () => {
    // bookings.service.ts's create()/updateStatus() await this synchronously
    // right after the booking/invoice/payment (or status change) is already
    // committed — a DB hiccup here must never turn an already-successful
    // request into a 500 to the client. Per-subscription sends are already
    // fire-and-forget (.catch, not awaited); the lookup itself was the one
    // step that could still reject.
    const findMany = jest.fn().mockRejectedValue(new Error('db down'));
    const service = new WebhooksService({
      webhookSubscription: { findMany },
    } as any);

    await expect(
      service.trigger('agency-a', 'BOOKING_CREATED', {}),
    ).resolves.toBeUndefined();
  });

  it('still fires real subscriptions when the lookup succeeds (via the outbox)', async () => {
    const deliveries: any[] = [];
    const findMany = jest
      .fn()
      .mockResolvedValue([{ id: 'sub-1', url: 'https://example.com/hook' }]);
    const service = new WebhooksService({
      webhookSubscription: { findMany },
      webhookDelivery: {
        create: jest.fn().mockImplementation(async (args: any) => {
          const d = { id: 'del-1', status: 'PENDING', attempts: 0, nextAttemptAt: new Date(), ...args.data };
          deliveries.push(d);
          return d;
        }),
        findMany: jest.fn().mockImplementation(async () =>
          deliveries.filter((d) => d.status === 'PENDING' && (d.nextAttemptAt == null || d.nextAttemptAt <= new Date())),
        ),
        update: jest.fn().mockImplementation(async ({ where, data }: any) => {
          const d = deliveries.find((x) => x.id === where.id);
          if (d) Object.assign(d, data);
          return d;
        }),
        updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
          if (where.id) {
            const d = deliveries.find((x) => x.id === where.id);
            if (d && d.status === 'PENDING' && (d.attempts ?? 0) < (where.attempts?.lt ?? 8) && (!d.nextAttemptAt || d.nextAttemptAt <= new Date())) {
              d.status = 'SENDING'; d.claimedAt = data.claimedAt ?? new Date();
              return { count: 1 };
            }
            return { count: 0 };
          }
          if (where.status === 'SENDING' && where.claimedAt) {
            let n = 0;
            for (const d of deliveries) {
              if (d.status === 'SENDING' && d.claimedAt && d.claimedAt.getTime() < where.claimedAt.lt.getTime()) { d.status = 'PENDING'; d.claimedAt = null; n++; }
            }
            return { count: n };
          }
          return { count: 0 };
        }),
      },
    } as any);
    const sendSpy = jest
      .spyOn(service as any, 'sendPayload')
      .mockResolvedValue(undefined);

    await service.trigger('agency-a', 'BOOKING_CREATED', { id: 'b1' });

    expect(sendSpy).toHaveBeenCalledTimes(1);
  });
});

/** R-05: webhook logs carry scheme+host only — no path, query or credentials. */
describe('WebhooksService — log redaction (R-05)', () => {
  const SECRET_URL =
    'https://user:pass@hooks.example.com:8443/incoming?token=supersecret123';
  const originalPost = axios.post.bind(axios);

  afterEach(() => {
    (axios as any).post = originalPost;
    jest.restoreAllMocks();
  });

  function makeService(subscriptions: any[]) {
    const deliveries: any[] = [];
    const subFindMany = jest.fn().mockResolvedValue(subscriptions);
    const deliveryCreate = jest.fn().mockImplementation(async (args: any) => {
      const d = {
        id: `del-${deliveries.length + 1}`,
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: new Date(),
        ...args.data,
      };
      deliveries.push(d);
      return d;
    });
    const deliveryFindMany = jest.fn().mockImplementation(async () => {
      const now = new Date();
      return deliveries.filter(
        (d) =>
          d.status === 'PENDING' &&
          (d.nextAttemptAt == null || d.nextAttemptAt <= now),
      );
    });
    const deliveryUpdate = jest.fn().mockImplementation(async ({ where, data }: any) => {
      const d = deliveries.find((x) => x.id === where.id);
      if (d) Object.assign(d, data);
      return d;
    });
    const deliveryUpdateMany = jest.fn().mockImplementation(async ({ where, data }: any) => {
      if (where.id) {
        const d = deliveries.find((x) => x.id === where.id);
        if (d && d.status === 'PENDING' && (d.attempts ?? 0) < (where.attempts?.lt ?? 8) && (!d.nextAttemptAt || d.nextAttemptAt <= new Date())) {
          d.status = 'SENDING'; d.claimedAt = data.claimedAt ?? new Date();
          return { count: 1 };
        }
        return { count: 0 };
      }
      if (where.status === 'SENDING' && where.claimedAt) {
        let n = 0;
        for (const d of deliveries) {
          if (d.status === 'SENDING' && d.claimedAt && d.claimedAt.getTime() < where.claimedAt.lt.getTime()) { d.status = 'PENDING'; d.claimedAt = null; n++; }
        }
        return { count: n };
      }
      return { count: 0 };
    });
    const service = new WebhooksService({
      webhookSubscription: { findMany: subFindMany },
      webhookDelivery: {
        create: deliveryCreate,
        findMany: deliveryFindMany,
        update: deliveryUpdate,
        updateMany: deliveryUpdateMany,
      },
    } as any);
    const logger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() };
    (service as any).logger = logger;
    return { service, logger, deliveries };
  }

  it('success log reduces the destination URL to scheme + host', async () => {
    (axios as any).post = jest.fn().mockResolvedValue({ status: 200 });
    const { service, logger } = makeService([{ url: SECRET_URL }]);

    await service.trigger('agency-a', 'BOOKING_CREATED', { id: 'b1' });
    // sendPayload is fire-and-forget from trigger(); let it settle.
    await new Promise((resolve) => setImmediate(resolve));

    const logged = logger.log.mock.calls.map((c: any[]) => String(c[0])).join('\n');
    expect(logged).toContain('https://hooks.example.com:8443');
    expect(logged).not.toContain('supersecret123');
    expect(logged).not.toContain('incoming');
    expect(logged).not.toContain('user:pass');
  });

  it('failure log reduces the destination URL to scheme + host', async () => {
    const { service, logger } = makeService([{ url: SECRET_URL }]);
    jest
      .spyOn(service as any, 'sendPayload')
      .mockRejectedValue(new Error('connect failed'));

    await service.trigger('agency-a', 'BOOKING_CREATED', { id: 'b1' });
    await new Promise((resolve) => setImmediate(resolve));

    const logged = logger.error.mock.calls.map((c: any[]) => String(c[0])).join('\n');
    expect(logged).toContain('https://hooks.example.com:8443');
    expect(logged).not.toContain('supersecret123');
    expect(logged).not.toContain('incoming');
  });
});

/**
 * F8 — durable outbox: a failed send must be retried with backoff (and
 * dead-lettered), never dropped. Covers enqueue (persisted snapshot), the
 * retry-not-dropped path, dead-lettering after MAX_ATTEMPTS, and retry after
 * the backoff elapses.
 */
describe('WebhooksService outbox (F8 — no dropped deliveries)', () => {
  function makeOutbox(subs: any[], deliveries: any[] = []) {
    const subFindMany = jest.fn().mockResolvedValue(subs);
    const deliveryCreate = jest.fn().mockImplementation(async (args: any) => {
      const d = { id: `del-${deliveries.length + 1}`, status: 'PENDING', attempts: 0, nextAttemptAt: new Date(), ...args.data };
      deliveries.push(d);
      return d;
    });
    const deliveryFindMany = jest.fn().mockImplementation(async () => {
      const now = new Date();
      return deliveries.filter((d) => d.status === 'PENDING' && (d.nextAttemptAt == null || d.nextAttemptAt <= now));
    });
    const deliveryUpdate = jest.fn().mockImplementation(async ({ where, data }: any) => {
      const d = deliveries.find((x) => x.id === where.id);
      if (d) {
        // Resolve Prisma's atomic increment (and plain numeric attempts, which
        // the service also writes on the failure path) so the in-memory row
        // reflects the update.
        if (data.attempts && typeof data.attempts === 'object' && typeof data.attempts.increment === 'number') {
          d.attempts += data.attempts.increment;
        } else if (typeof data.attempts === 'number') {
          d.attempts = data.attempts;
        }
        const { attempts, ...rest } = data;
        Object.assign(d, rest);
      }
      return d;
    });
    // Atomic claim (PENDING->SENDING) + stale-SENDING reset, mirroring the service.
    const deliveryUpdateMany = jest.fn().mockImplementation(async ({ where, data }: any) => {
      if (where.status === 'SENDING' && where.claimedAt) {
        let n = 0;
        for (const d of deliveries) {
          if (d.status === 'SENDING' && d.claimedAt && d.claimedAt.getTime() < where.claimedAt.lt.getTime()) {
            d.status = 'PENDING'; d.claimedAt = null; n++;
          }
        }
        return { count: n };
      }
      if (where.id) {
        const d = deliveries.find((x) => x.id === where.id);
        const maxAttempts = where.attempts?.lt ?? 8;
        const due = !d.nextAttemptAt || d.nextAttemptAt <= new Date();
        if (d && d.status === 'PENDING' && d.attempts < maxAttempts && due) {
          d.status = 'SENDING'; d.claimedAt = data.claimedAt ?? new Date();
          return { count: 1 };
        }
        return { count: 0 };
      }
      return { count: 0 };
    });
    const service = new WebhooksService({
      webhookSubscription: { findMany: subFindMany },
      webhookDelivery: { create: deliveryCreate, findMany: deliveryFindMany, update: deliveryUpdate, updateMany: deliveryUpdateMany },
    } as any);
    return { service, deliveries, deliveryCreate };
  }

  it('enqueues a persisted snapshot per subscription and delivers it on flush', async () => {
    const { service, deliveries, deliveryCreate } = makeOutbox([
      { id: 'sub-1', url: 'https://example.com/hook', secret: 's3cr3t' },
    ]);
    const post = jest.spyOn(axios, 'post').mockResolvedValue({ status: 200 });

    await service.trigger('agency-a', 'BOOKING_CREATED', { id: 'b1' });

    expect(deliveryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          url: 'https://example.com/hook',
          secret: 's3cr3t',
          event: 'BOOKING_CREATED',
          status: 'PENDING',
        }),
      }),
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(deliveries[0].status).toBe('DELIVERED');
  });

  it('does NOT drop a failed send — schedules a backoff retry (attempts++, future nextAttemptAt)', async () => {
    const { service, deliveries } = makeOutbox([
      { id: 'sub-1', url: 'https://example.com/hook', secret: 's3cr3t' },
    ]);
    jest.spyOn(axios, 'post').mockRejectedValue(new Error('endpoint down'));

    await service.trigger('agency-a', 'BOOKING_CREATED', { id: 'b1' });

    const d = deliveries[0];
    expect(d.status).toBe('PENDING'); // retried, not dropped
    expect(d.attempts).toBe(1);
    expect(d.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    expect(d.lastError).toContain('endpoint down');
  });

  it('dead-letters after MAX_ATTEMPTS instead of looping forever', async () => {
    const { service, deliveries } = makeOutbox([
      { id: 'sub-1', url: 'https://example.com/hook', secret: 's3cr3t' },
    ]);
    jest.spyOn(axios, 'post').mockRejectedValue(new Error('down'));

    await service.trigger('agency-a', 'BOOKING_CREATED', { id: 'b1' });
    // force due each sweep so the backoff doesn't block progress to DEAD
    for (let i = 0; i < 10 && deliveries[0].status === 'PENDING'; i++) {
      deliveries[0].nextAttemptAt = new Date(Date.now() - 1000);
      await service.flushDue();
    }
    expect(deliveries[0].status).toBe('DEAD');
    expect(deliveries[0].attempts).toBe(8); // MAX_ATTEMPTS
  });

  it('retries a due failed delivery once its backoff elapses', async () => {
    const { service, deliveries } = makeOutbox([
      { id: 'sub-1', url: 'https://example.com/hook', secret: 's3cr3t' },
    ]);
    jest.spyOn(axios, 'post').mockRejectedValueOnce(new Error('down')); // first attempt fails
    await service.trigger('agency-a', 'BOOKING_CREATED', { id: 'b1' });
    expect(deliveries[0].status).toBe('PENDING');
    expect(deliveries[0].attempts).toBe(1);

    deliveries[0].nextAttemptAt = new Date(Date.now() - 1000); // backoff elapsed
    jest.spyOn(axios, 'post').mockResolvedValueOnce({ status: 200 }); // now succeeds
    await service.flushDue();

    expect(deliveries[0].status).toBe('DELIVERED');
    expect(deliveries[0].attempts).toBe(2);
  });
});
