import { readMessage } from '../src/bridge';
import { isOurs, mayOpenOutside, safeName } from '../src/links';
import { toLang, words } from '../src/texts';

describe('links', () => {
  it.each(['https://www.carhub.codes/', 'https://carhub.codes', 'https://atlas.carhub.codes/cars?x=1', 'HTTPS://WWW.CARHUB.CODES/login'])('keeps %s in the app', (u) => expect(isOurs(u)).toBe(true));
  it.each([
    'http://www.carhub.codes/', 'https://carhub.codes.evil.com/', 'https://evilcarhub.codes/', 'https://evil.com/#www.carhub.codes',
    'https://www.carhub.codes@evil.com/', 'https://evil.com/?https://www.carhub.codes/', 'https://wa.me/212600000000', 'javascript:alert(1)',
  ])('does not keep %s', (u) => expect(isOurs(u)).toBe(false));
  it('opens only safe addresses outside', () => {
    for (const u of ['https://wa.me/1', 'tel:+212600', 'mailto:a@b.c']) expect(mayOpenOutside(u)).toBe(true);
    for (const u of ['javascript:alert(1)', 'file:///etc/hosts', 'intent://x#Intent;end', 'content://x']) expect(mayOpenOutside(u)).toBe(false);
  });
});

describe('files', () => {
  it('makes a name without folders', () => {
    expect(safeName('../../etc/passwd')).toBe('etcpasswd');
    expect(safeName('Contrat Été 12/2026.pdf')).toBe('Contrat Été 122026.pdf');
    expect(safeName('عقد.pdf')).toBe('عقد.pdf');
    expect(safeName(undefined)).toBe('carhub');
  });
});

describe('permissions', () => {
  const { ios, android } = (require('../app.json') as { expo: { ios: { infoPlist: Record<string, string> }; android: { permissions: string[]; blockedPermissions: string[] } } }).expo;
  it('Android never declares the camera: else the page offers only files', () => {
    expect(android.permissions).toEqual([]);
    expect(android.blockedPermissions).toContain('android.permission.CAMERA');
  });
  it('iPhone has a text for everything that a page can open', () => {
    for (const key of ['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription', 'NSMicrophoneUsageDescription', 'NSFaceIDUsageDescription']) {
      expect(ios.infoPlist[key]).toBeTruthy();
      for (const lang of ['fr', 'ar', 'en']) expect((require(`../languages/${lang}.json`) as { ios: Record<string, string> }).ios[key]).toBeTruthy();
    }
  });
});

describe('texts and messages', () => {
  it('speaks French when the language is not known', () => {
    expect(toLang('es')).toBe('fr');
    expect(toLang('ar-MA')).toBe('ar');
    for (const l of ['fr', 'ar', 'en'] as const) for (const w of ['offline', 'locked', 'file', 'link'] as const) expect(words(w, l).button).toBeTruthy();
  });
  it('ignores broken messages', () => {
    expect(readMessage('no')).toBeNull();
    expect(readMessage('null')).toBeNull();
    expect(readMessage('{"type":"problem"}')).toEqual({ type: 'problem' });
  });
});
