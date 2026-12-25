import { describe, expect, it } from 'vitest';
import { countries, countryName } from './countries';

describe('countries', () => {
  it('shows a name, never the two letters', () => {
    expect(countryName('ma', 'fr')).toBe('Maroc');
    expect(countryName('FR', 'en')).toBe('France');
    expect(countryName('Marocaine', 'fr')).toBe('Marocaine');
    expect(countryName(null, 'fr')).toBe('');
  });
  it('starts with Morocco and has each country once', () => {
    const list = countries('fr');
    expect(list[0]).toEqual({ code: 'MA', name: 'Maroc' });
    expect(new Set(list.map((c) => c.code)).size).toBe(list.length);
    expect(list.every((c) => c.name.length > 2)).toBe(true);
  });
});
