import { BadRequestException, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PaymentGatewayService } from './payment-gateway.service';
import { MockGateway } from './providers/mock.gateway';
import { StripeGateway } from './providers/stripe.gateway';
import { CmiGateway } from './providers/cmi.gateway';

describe('PaymentGatewayService (provider selection + mock adapter)', () => {
  const ORIGINAL = process.env.PAYMENT_PROVIDER;
  const ORIGINAL_DEPLOY_STAGE = process.env.DEPLOY_STAGE;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.PAYMENT_PROVIDER;
    else process.env.PAYMENT_PROVIDER = ORIGINAL;
    if (ORIGINAL_DEPLOY_STAGE === undefined) delete process.env.DEPLOY_STAGE;
    else process.env.DEPLOY_STAGE = ORIGINAL_DEPLOY_STAGE;
  });

  const make = () =>
    new PaymentGatewayService(
      new MockGateway(),
      new StripeGateway(),
      new CmiGateway(),
    );

  it('defaults to MOCK when PAYMENT_PROVIDER is unset', () => {
    delete process.env.PAYMENT_PROVIDER;
    expect(make().activeProvider).toBe('MOCK');
  });

  it('falls back to MOCK on an unknown PAYMENT_PROVIDER', () => {
    process.env.PAYMENT_PROVIDER = 'paypal';
    expect(make().activeProvider).toBe('MOCK');
  });

  it('unknown-provider warning never logs the configured env value (R-09)', () => {
    const secretish = 'super-secret-provider-value';
    process.env.PAYMENT_PROVIDER = secretish;
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    let logged = '';
    try {
      expect(make().activeProvider).toBe('MOCK');
    } finally {
      logged = warn.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      warn.mockRestore();
    }
    expect(logged).not.toContain(secretish);
    expect(logged).not.toContain(secretish.toUpperCase());
    expect(logged).toContain(`length=${secretish.length}`);
  });

  it('MOCK createCheckout returns a deterministic providerRef + redirect url', async () => {
    delete process.env.PAYMENT_PROVIDER;
    const out = await make().createCheckout({
      sessionId: 'sess-123',
      amount: 4500,
      currency: 'MAD',
      description: 'Booking payment',
      successUrl: 'http://localhost:3002/ok',
      cancelUrl: 'http://localhost:3002/cancel',
    });
    expect(out.providerRef).toBe('mock_sess-123');
    expect(out.redirectUrl).toContain('ref=mock_sess-123');
  });

  it('MOCK parseWebhook reads paid/failed and rejects a missing ref', async () => {
    delete process.env.PAYMENT_PROVIDER;
    const svc = make();
    await expect(
      svc.parseWebhook(
        'mock',
        JSON.stringify({ providerRef: 'mock_x', status: 'PAID', amount: 4500 }),
        {},
      ),
    ).resolves.toEqual({ providerRef: 'mock_x', paid: true, amount: 4500 });

    await expect(
      svc.parseWebhook(
        'mock',
        JSON.stringify({ providerRef: 'mock_x', status: 'FAILED' }),
        {},
      ),
    ).resolves.toEqual({ providerRef: 'mock_x', paid: false, amount: undefined });

    await expect(svc.parseWebhook('mock', '{}', {})).rejects.toThrow();
  });

  it('rejects a webhook for a provider that is not the active one', async () => {
    delete process.env.PAYMENT_PROVIDER; // MOCK active
    await expect(make().parseWebhook('stripe', '{}', {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('STRIPE/CMI adapters fail loud until configured — never silently no-op', async () => {
    const key = process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_SECRET_KEY;
    try {
      // Stripe is real now but dormant without a key.
      await expect(
        new StripeGateway().createCheckout({} as any),
      ).rejects.toThrow(/STRIPE_SECRET_KEY/i);
    } finally {
      if (key !== undefined) process.env.STRIPE_SECRET_KEY = key;
    }
    // CMI is still a scaffold (needs a bank merchant contract).
    await expect(new CmiGateway().createCheckout({} as any)).rejects.toThrow(
      /not implemented\/configured/i,
    );
  });

  describe('production payment fail-safe', () => {
    const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
    afterEach(() => {
      if (ORIGINAL_NODE_ENV === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = ORIGINAL_NODE_ENV;
    });

    it('refuses to construct when NODE_ENV=production and PAYMENT_PROVIDER is unset (would silently default to MOCK)', () => {
      delete process.env.PAYMENT_PROVIDER;
      process.env.NODE_ENV = 'production';
      expect(() => make()).toThrow(/DEPLOY_STAGE=production requires PAYMENT_PROVIDER=DISABLED/);
    });

    it('refuses to construct when NODE_ENV=production and PAYMENT_PROVIDER is explicitly "mock"', () => {
      process.env.PAYMENT_PROVIDER = 'mock';
      process.env.NODE_ENV = 'production';
      expect(() => make()).toThrow(/DEPLOY_STAGE=production requires PAYMENT_PROVIDER=DISABLED/);
    });

    it('refuses to construct when NODE_ENV=production and PAYMENT_PROVIDER is unrecognized (falls back to MOCK)', () => {
      process.env.PAYMENT_PROVIDER = 'paypal';
      process.env.NODE_ENV = 'production';
      expect(() => make()).toThrow(/DEPLOY_STAGE=production requires PAYMENT_PROVIDER=DISABLED/);
    });

    it('allows DISABLED in production and rejects checkout/webhooks with 503', async () => {
      process.env.PAYMENT_PROVIDER = 'disabled';
      process.env.NODE_ENV = 'production';
      const svc = make();
      expect(svc.activeProvider).toBe('DISABLED');
      expect(() => svc.createCheckout({} as any)).toThrow(ServiceUnavailableException);
      await expect(svc.parseWebhook('stripe', '{}', {})).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('still allows MOCK outside production', () => {
      delete process.env.PAYMENT_PROVIDER;
      process.env.NODE_ENV = 'test';
      expect(make().activeProvider).toBe('MOCK');
    });

    it('fail-closed fallback: production without DEPLOY_STAGE rejects a real provider until its contract gate', () => {
      delete process.env.DEPLOY_STAGE;
      process.env.PAYMENT_PROVIDER = 'stripe';
      process.env.NODE_ENV = 'production';
      expect(() => make()).toThrow(/DEPLOY_STAGE=production requires PAYMENT_PROVIDER=DISABLED/);
    });
  });

  describe('DEPLOY_STAGE hosted validation (P1-07)', () => {
    const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
    afterEach(() => {
      if (ORIGINAL_NODE_ENV === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = ORIGINAL_NODE_ENV;
    });

    const HOSTED = ['preview', 'staging', 'pilot', 'production'] as const;

    it('unset DEPLOY_STAGE preserves legacy defaults outside production (unset and unknown both resolve to MOCK)', () => {
      delete process.env.DEPLOY_STAGE;
      process.env.NODE_ENV = 'test';
      delete process.env.PAYMENT_PROVIDER;
      expect(make().activeProvider).toBe('MOCK');
      process.env.PAYMENT_PROVIDER = 'paypal';
      expect(make().activeProvider).toBe('MOCK');
    });

    it.each(HOSTED)(
      'DEPLOY_STAGE=%s with unset PAYMENT_PROVIDER fails startup',
      (stage) => {
        process.env.DEPLOY_STAGE = stage;
        process.env.NODE_ENV = 'test';
        delete process.env.PAYMENT_PROVIDER;
        expect(() => make()).toThrow(/DEPLOY_STAGE=.*requires PAYMENT_PROVIDER=DISABLED/);
      },
    );

    it.each(HOSTED)(
      'DEPLOY_STAGE=%s with PAYMENT_PROVIDER=mock fails startup',
      (stage) => {
        process.env.DEPLOY_STAGE = stage;
        process.env.NODE_ENV = 'test';
        process.env.PAYMENT_PROVIDER = 'mock';
        expect(() => make()).toThrow(/DEPLOY_STAGE=.*requires PAYMENT_PROVIDER=DISABLED/);
      },
    );

    it.each(HOSTED)(
      'DEPLOY_STAGE=%s with unknown PAYMENT_PROVIDER fails startup (would fall back to MOCK)',
      (stage) => {
        process.env.DEPLOY_STAGE = stage;
        process.env.NODE_ENV = 'test';
        process.env.PAYMENT_PROVIDER = 'paypal';
        expect(() => make()).toThrow(/DEPLOY_STAGE=.*requires PAYMENT_PROVIDER=DISABLED/);
      },
    );

    it.each(HOSTED)(
      'DEPLOY_STAGE=%s with PAYMENT_PROVIDER=disabled passes and stays DISABLED',
      (stage) => {
        process.env.DEPLOY_STAGE = stage;
        process.env.NODE_ENV = 'test';
        process.env.PAYMENT_PROVIDER = 'disabled';
        const svc = make();
        expect(svc.activeProvider).toBe('DISABLED');
        expect(() => svc.createCheckout({} as any)).toThrow(
          ServiceUnavailableException,
        );
      },
    );

    it('hosted stage rejects a real provider (STRIPE) until its own contract gate allows it', () => {
      process.env.DEPLOY_STAGE = 'production';
      process.env.NODE_ENV = 'production';
      process.env.PAYMENT_PROVIDER = 'stripe';
      expect(() => make()).toThrow(/DEPLOY_STAGE=production requires PAYMENT_PROVIDER=DISABLED/);
    });

    it('unrecognised DEPLOY_STAGE preserves legacy behaviour (MOCK outside production allowed)', () => {
      process.env.DEPLOY_STAGE = 'development';
      process.env.NODE_ENV = 'test';
      delete process.env.PAYMENT_PROVIDER;
      expect(make().activeProvider).toBe('MOCK');
    });
  });
});
