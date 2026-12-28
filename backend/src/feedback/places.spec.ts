import { placeOf } from './places';

describe('The name of a page, for counting', () => {
  it('keeps the kind of page and drops every number', () => {
    expect(placeOf('/landing')).toBe('/landing');
    expect(placeOf('/dashboard/bookings?booking=abc-123')).toBe('/dashboard/bookings');
    expect(placeOf('/dashboard/fleet/66f06fea-0d8b-57e7-a627-5ff5d3c2c3bb')).toBe('/dashboard/fleet/…');
    expect(placeOf('/dashboard/customers/42/')).toBe('/dashboard/customers/…');
    expect(placeOf('/cars/66f06fea')).toBe('/cars/car');
    expect(placeOf('/agency/atlas-rent')).toBe('/agency');
    expect(placeOf('/agency/atlas-rent/66f06fea')).toBe('/agency/car');
  });

  it('counts only pages we know, and no private link', () => {
    for (const path of ['/sign/secret-token', '/review/abc', '/estimate-approval/t', '/api/auth/me', 'https://x.y/landing', '/dashboardx', '', `/landing/${'a'.repeat(300)}`]) expect(placeOf(path)).toBeNull();
  });
});
