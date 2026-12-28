import { sameDaysWhere } from './overlap';

const at = (iso: string) => new Date(iso);
const overlaps = (a: [string, string], b: [string, string]) => {
  const w = sameDaysWhere(at(b[0]), at(b[1]));
  return at(a[0]) < w.startDate.lt && at(a[1]) >= w.endDate.gte;
};

describe('sameDaysWhere', () => {
  const booked: [string, string] = ['2026-12-24T09:00:00Z', '2026-12-26T18:00:00Z'];

  it('lets the next client take the car on the day it comes back', () => {
    expect(overlaps(booked, ['2026-12-26T00:00:00Z', '2026-12-28T00:00:00Z'])).toBe(false);
    expect(overlaps(booked, ['2026-12-22T00:00:00Z', '2026-12-24T00:00:00Z'])).toBe(false);
  });

  it('refuses every other shared day', () => {
    expect(overlaps(booked, ['2026-12-25T00:00:00Z', '2026-12-28T00:00:00Z'])).toBe(true);
    expect(overlaps(booked, ['2026-12-20T00:00:00Z', '2026-12-25T00:00:00Z'])).toBe(true);
    expect(overlaps(booked, ['2026-12-20T00:00:00Z', '2026-12-31T00:00:00Z'])).toBe(true);
    expect(overlaps(booked, ['2026-12-25T00:00:00Z', '2026-12-26T00:00:00Z'])).toBe(true);
  });
});
