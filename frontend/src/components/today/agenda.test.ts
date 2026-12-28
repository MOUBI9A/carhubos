import { describe, expect, it } from 'vitest';
import { agendaOf } from './agenda';

const row = (id: string, status: string, startDate: string, endDate: string) =>
  ({
    id, status, startDate: `${startDate}T10:00:00.000Z`, endDate: `${endDate}T10:00:00.000Z`, carId: id, totalPrice: 100,
    car: { brand: 'Kia', model: 'Picanto', licensePlate: '1-A-1' },
    customer: { firstName: 'Sara', lastName: 'B', phone: '+212600000000' },
  }) as Parameters<typeof agendaOf>[0][number];

describe('agendaOf', () => {
  it('sorts the bookings of today into leave, come back and late', () => {
    const agenda = agendaOf(
      [
        row('leaves', 'APPROVED', '2026-12-24', '2026-12-27'),
        row('back', 'ACTIVE', '2026-12-20', '2026-12-24'),
        row('late', 'OVERDUE', '2026-12-18', '2026-12-23'),
        row('asked', 'REQUESTED', '2026-12-24', '2026-12-26'),
        row('soon', 'APPROVED', '2026-12-26', '2026-12-28'),
        row('done', 'COMPLETED', '2026-12-20', '2026-12-24'),
      ],
      '2026-12-24',
    );
    expect(agenda.pickups.map((v) => v.id)).toEqual(['leaves']);
    expect(agenda.returns.map((v) => v.id)).toEqual(['back']);
    expect(agenda.late.map((v) => v.id)).toEqual(['late']);
    expect(agenda.next.map((v) => v.id)).toEqual(['soon']);
  });

  it('puts the cars with an hour first, earliest first, and keeps the place of giving or of the return', () => {
    const agenda = agendaOf(
      [
        row('no-hour', 'APPROVED', '2026-12-24', '2026-12-27'),
        { ...row('afternoon', 'APPROVED', '2026-12-24', '2026-12-27'), giveTime: '15:00', givePlace: 'Airport' },
        { ...row('morning', 'APPROVED', '2026-12-24', '2026-12-27'), giveTime: '09:30' },
        { ...row('back', 'ACTIVE', '2026-12-20', '2026-12-24'), givePlace: 'Airport', backPlace: 'Hotel Atlas', backTime: '18:00' },
      ],
      '2026-12-24',
    );
    expect(agenda.pickups.map((v) => v.id)).toEqual(['morning', 'afternoon', 'no-hour']);
    expect(agenda.pickups[1]).toMatchObject({ time: '15:00', place: 'Airport' });
    expect(agenda.returns[0]).toMatchObject({ time: '18:00', place: 'Hotel Atlas' });
  });
});
