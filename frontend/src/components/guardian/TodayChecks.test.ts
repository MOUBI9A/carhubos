import { describe, expect, it } from 'vitest';
import { toFilm } from './TodayChecks';

const rental = (id: string, status: string, startDate: string, endDate: string) => ({ id, status, startDate, endDate });

describe('to film today', () => {
  it('shows the cars that leave or come back today, until they are filmed', () => {
    const rentals = [
      rental('leaves', 'APPROVED', '2026-12-26T00:00:00Z', '2026-12-28T00:00:00Z'),
      rental('left', 'ACTIVE', '2026-12-26T00:00:00Z', '2026-12-28T00:00:00Z'),
      rental('back', 'ACTIVE', '2026-12-20T00:00:00Z', '2026-12-26T00:00:00Z'),
      rental('late', 'OVERDUE', '2026-12-20T00:00:00Z', '2026-12-24T00:00:00Z'),
      rental('closed', 'COMPLETED', '2026-12-20T00:00:00Z', '2026-12-26T00:00:00Z'),
      rental('away', 'ACTIVE', '2026-12-20T00:00:00Z', '2026-12-30T00:00:00Z'),
      rental('later', 'APPROVED', '2026-12-29T00:00:00Z', '2026-12-30T00:00:00Z'),
    ];
    const list = toFilm(rentals, [{ bookingId: 'left', phase: 'OUT' }, { bookingId: 'back', phase: 'OUT' }], '2026-12-26');
    expect(list.map((x) => `${x.rental.id} ${x.phase}`)).toEqual(['leaves OUT', 'back IN', 'late IN', 'closed IN']);
  });
});
