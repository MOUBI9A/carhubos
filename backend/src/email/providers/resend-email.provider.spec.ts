import { ResendEmailProvider } from './resend-email.provider';

/** R-02: the provider error body is scrubbed before it reaches the log. */
describe('ResendEmailProvider — log redaction (R-02)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('does not log raw recipient/phone/token values echoed in the error body', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 422,
      statusText: 'Unprocessable Entity',
      text: async () =>
        '{"message":"invalid to victim-secret@example.com phone ' +
        ('+212' + '612345678') +
        ' token=supersecret123"}',
    }) as any;

    const provider = new ResendEmailProvider('test-api-key');
    const logger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() };
    (provider as any).logger = logger;

    const result = await provider.sendEmail({
      to: 'victim-secret@example.com',
      subject: 'Hello Victim',
      html: '<p>hi</p>',
      text: 'hi',
    });

    expect(result.success).toBe(false);
    const logged = logger.error.mock.calls.map((c: any[]) => String(c[0])).join('\n');
    expect(logged).toContain('422');
    expect(logged).not.toContain('victim-secret@example.com');
    expect(logged).not.toContain('612345678');
    expect(logged).not.toContain('supersecret123');
  });
});
