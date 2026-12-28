import { cleanDomain, hostPart, isApex, rootHost } from './names';

describe('the domain an owner types', () => {
  it.each([
    ['atlas-rent.ma', 'atlas-rent.ma'],
    [' https://WWW.Atlas-Rent.ma/cars?x=1 ', 'atlas-rent.ma'],
    ['location.atlas.co.ma', 'location.atlas.co.ma'],
    ['xn--mgbb.xn--mgbc0a9azcg', 'xn--mgbb.xn--mgbc0a9azcg'],
  ])('%s', (typed, clean) => expect(cleanDomain(typed)).toBe(clean));
  it.each(['atlas', '', '127.0.0.1', 'http://10.0.0.1:80', '-a.ma', 'a b.ma', 'a..ma', 'localhost', 'x.ma<script>'])('refuses "%s"', (typed) => expect(cleanDomain(typed)).toBeNull());

  it('knows when www belongs to it', () => {
    expect([isApex('atlas.ma'), isApex('atlas.co.ma'), isApex('cars.atlas.ma'), isApex('co.ma')]).toEqual([true, true, false, true]);
  });
  it('says what to write at the seller', () => {
    expect(hostPart('www.atlas.ma', 'atlas.ma')).toBe('www');
    expect(hostPart('atlas.co.ma', 'atlas.co.ma')).toBe('@');
    expect(hostPart('cars.atlas.ma', 'cars.atlas.ma')).toBe('cars');
    expect(hostPart('_vercel.atlas.ma', 'cars.atlas.ma')).toBe('_vercel');
  });
  it('our own address', () => expect(rootHost('https://www.carhub.codes')).toEqual({ host: 'carhub.codes', port: '', protocol: 'https:' }));
});
