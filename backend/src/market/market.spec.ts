import { categoryOf } from './category';
import { checkStay, readStay } from './days';
import { phoneKey } from '../common/phone';
import { whatsappNumber } from './requests.service';
import { freeSlug, slugify, SLUG_RULE } from './slug';
import { accountName } from './website.service';
import { photoType } from '../media/public-photos.service';

describe('the web name of an agency', () => {
  it('is short, readable and safe in an address', () => {
    expect(slugify('Atlas Rent, Fès')).toBe('atlas-rent-fes');
    expect(slugify('  --CAR & Co!! ')).toBe('car-co');
    expect(slugify('وكالة الأطلس')).toBe('');
    expect(slugify('x'.repeat(39) + ' yy')).toHaveLength(39);
  });
  it('is never used twice, and never a word of ours', async () => {
    const used = new Set(['atlas-rent', 'atlas-rent-2']);
    const free = (s: string) => Promise.resolve(!used.has(s));
    expect(await freeSlug('Rima Car', free)).toBe('rima-car');
    expect(await freeSlug('Atlas Rent', free)).toBe('atlas-rent-3');
    expect(await freeSlug('Cars', free, () => 'ab12')).toBe('cars-ab12');
    expect(await freeSlug('وكالة', free, () => 'ab12')).toBe('agency-ab12');
    for (const name of ['Rima Car', 'Atlas Rent', 'Cars', 'وكالة', 'A']) expect(await freeSlug(name, free)).toMatch(SLUG_RULE);
  });
});

describe('the kind of car', () => {
  it.each([
    ['Dacia', 'Logan', 'SEDAN'],
    ['Dacia', 'Sandero', 'CITY'],
    ['Dacia', 'Sandero Stepway', 'SUV'],
    ['Peugeot', '3008', 'SUV'],
    ['Peugeot', '208', 'CITY'],
    ['Fiat', '500', 'CITY'],
    ['Citroën', 'Berlingo', 'VAN'],
    ['Mercedes-Benz', 'C-Class', 'SEDAN'],
    ['Mercedes-AMG', 'GT R', 'LUXURY'],
    ['Porsche', 'Panamera', 'LUXURY'],
    ['Unknown', 'Thing', 'SEDAN'],
  ])('%s %s is %s', (brand, model, kind) => expect(categoryOf({ brand, model })).toBe(kind));
  it('follows the agency when it chose', () => expect(categoryOf({ brand: 'Dacia', model: 'Logan', category: 'LUXURY' })).toBe('LUXURY'));
});

describe('the days', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  it('starts tomorrow for 3 days when the address says nothing useful', () => {
    expect(readStay(undefined, undefined, now)).toMatchObject({ from: '2026-12-27', to: '2026-12-30', days: 3 });
    expect(readStay('2020-01-01', 'hello', now)).toMatchObject({ from: '2026-12-27', to: '2026-12-30' });
    expect(readStay('2027-02-30', undefined, now).from).toBe('2026-12-27');
    expect(readStay('2027-01-10', '2027-01-08', now)).toMatchObject({ from: '2027-01-10', to: '2027-01-13' });
  });
  it('refuses impossible days in a request', () => {
    expect(checkStay('2026-12-26', '2026-12-28', now).days).toBe(2);
    for (const [a, b] of [['2026-12-25', '2026-12-28'], ['2026-12-28', '2026-12-28'], ['2027-01-01', '2027-06-01'], ['x', 'y']]) {
      expect(() => checkStay(a, b, now)).toThrow();
    }
  });
});

describe('phones', () => {
  it('knows the same phone in every writing', () => {
    for (const p of ['0612345678', '06 12 34 56 78', '+212 612-345-678', '00212612345678', '+2120612345678']) expect(phoneKey(p)).toBe('612345678');
  });
  it('gives WhatsApp the country code', () => {
    expect(whatsappNumber('06 12 34 56 78')).toBe('212612345678');
    expect(whatsappNumber('+33 6 12 34 56 78')).toBe('33612345678');
    expect(whatsappNumber('123')).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });
});

describe('what an owner types', () => {
  it('reads an account from a link, an @ or the name', () => {
    for (const v of ['https://www.instagram.com/atlas.rent/?hl=fr', '@atlas.rent', ' atlas.rent ', 'instagram.com/atlas.rent']) expect(accountName(v)).toBe('atlas.rent');
    expect(accountName('  ')).toBeNull();
    expect(() => accountName('a b<script')).toThrow();
  });
  it('accepts photos only, by their content', () => {
    expect(photoType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('jpg');
    expect(photoType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(photoType(Buffer.from('RIFF0000WEBPVP8 '))).toBe('webp');
  });
});
