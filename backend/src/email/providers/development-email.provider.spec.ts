import { DevelopmentEmailProvider } from './development-email.provider';

/** R-02: the dev/mock provider must not log the recipient or subject. */
describe('DevelopmentEmailProvider — log redaction (R-02)', () => {
  it('logs neither the recipient email nor the subject', async () => {
    const provider = new DevelopmentEmailProvider(false);
    const logger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() };
    (provider as any).logger = logger;

    const result = await provider.sendEmail({
      to: 'victim-secret@example.com',
      subject: 'Your verification code SECRET-SUBJECT-999 for Victim',
      html: '<p>hi</p>',
      text: 'hi',
    });

    expect(result.success).toBe(true);
    const logged = logger.log.mock.calls.map((c: any[]) => String(c[0])).join('\n');
    expect(logged).not.toContain('victim-secret@example.com');
    expect(logged).not.toContain('SECRET-SUBJECT-999');
    expect(logged).toContain('[redacted-email]');
  });

  it('still refuses to mock-deliver in production', async () => {
    const provider = new DevelopmentEmailProvider(true);
    const result = await provider.sendEmail({
      to: 'a@b.com',
      subject: 's',
      html: '',
      text: '',
    });
    expect(result.success).toBe(false);
  });
});
