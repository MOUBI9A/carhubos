import { describe, expect, it } from 'vitest';
import { doorOf, isHousePage, mainSite } from './hosts';

describe('which door did the visitor use', () => {
  it.each([
    ['www.carhub.codes', { kind: 'main' }],
    ['carhub.codes:443', { kind: 'main' }],
    ['carhubos-abc.vercel.app', { kind: 'main' }],
    ['localhost:3002', { kind: 'main' }],
    ['127.0.0.1:3002', { kind: 'main' }],
    [null, { kind: 'main' }],
    ['Atlas-Rent.carhub.codes', { kind: 'name', slug: 'atlas-rent' }],
    ['www.atlas-rent.ma', { kind: 'own', host: 'www.atlas-rent.ma' }],
    ['evilcarhub.codes', { kind: 'own', host: 'evilcarhub.codes' }],
  ])('%s', (host, door) => expect(doorOf(host)).toEqual(door));

  it('knows the pages of the house', () => {
    expect([isHousePage('/dashboard/cars'), isHousePage('/login'), isHousePage('/'), isHousePage('/3f2b1c4d')]).toEqual([true, true, false, false]);
    expect(mainSite('/login')).toBe('https://www.carhub.codes/login');
  });
});
