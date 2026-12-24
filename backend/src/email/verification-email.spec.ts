import { buildVerificationEmail, toEmailLocale } from './verification-email';

const URL = 'https://www.carhub.codes/verify-email?token=abc123';

describe('verification email', () => {
  it('uses French unless the site language is Arabic or English', () => {
    expect(toEmailLocale(undefined)).toBe('fr');
    expect(toEmailLocale('de')).toBe('fr');
    expect(toEmailLocale('ar')).toBe('ar');
    expect(toEmailLocale('en')).toBe('en');
  });

  it.each(['fr', 'en', 'ar'] as const)('has the link in text and html (%s)', (locale) => {
    const mail = buildVerificationEmail('Nora Alami', URL, locale);
    expect(mail.text).toContain(URL);
    expect(mail.html).toContain(`href="${URL}"`);
    expect(mail.html).toContain(`lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"`);
    expect(mail.text).toContain('Nora');
    expect(mail.subject).toContain('CarHub');
  });

  it('never carries text or links a stranger typed as a name', () => {
    for (const name of [
      '<img src=x onerror=alert(1)>',
      'win-money.example.com now',
      'https://evil.example claim',
      'x'.repeat(200),
      '',
    ]) {
      const mail = buildVerificationEmail(name, URL, 'en');
      expect(mail.html).toContain('>Hello,<');
      expect(mail.text.startsWith('Hello,\n')).toBe(true);
      expect(mail.html).not.toContain('evil');
      expect(mail.html).not.toContain('win-money');
    }
  });

  it('keeps accents, Arabic names and simple hyphens', () => {
    expect(buildVerificationEmail('Zoé-Anne B', URL, 'fr').text).toContain('Bonjour Zoé-Anne,');
    expect(buildVerificationEmail("N'Golo K", URL, 'fr').text).toContain("Bonjour N'Golo,");
    expect(buildVerificationEmail('حمزة م', URL, 'ar').text).toContain('مرحبًا حمزة');
  });
});
