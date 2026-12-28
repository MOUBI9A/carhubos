import { buildReviewEmail, cleanComment, publicName } from './review-text';

describe('what clients write', () => {
  it('keeps the words and drops links, addresses and phone numbers', () => {
    expect(cleanComment('Très bien, <b>merci</b>! 5 jours, 300 MAD')).toBe('Très bien, merci! 5 jours, 300 MAD');
    expect(cleanComment('Call +212 6 12 34 56 78 or me@mail.com, see https://x.io/a and cars.ma')).toBe('Call … or … see … and …');
    expect(cleanComment('سيارة نظيفة 👍')).toBe('سيارة نظيفة 👍');
    expect(cleanComment('  \n ')).toBeNull();
    expect(cleanComment('a'.repeat(900))).toHaveLength(600);
  });
  it('shows only the first letter of the family name', () => {
    expect(publicName('Salma', 'Tazi')).toBe('Salma T.');
    expect(publicName('سلمى', 'التازي')).toBe('سلمى ا.');
    expect(publicName('Ali', '')).toBe('Ali');
  });
  it('writes the email in the language of the agency', () => {
    for (const l of ['fr', 'en', 'ar'] as const) {
      const mail = buildReviewEmail({ clientName: 'Ali', agency: 'Atlas <b>', car: 'Dacia Logan', link: 'https://carhub.codes/review/abc' }, l);
      expect(mail.html).toContain('https://carhub.codes/review/abc');
      expect(mail.html).not.toContain('Atlas <b>');
    }
  });
});
