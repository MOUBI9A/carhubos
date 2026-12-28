import type { Booking } from '@/app/(owner)/dashboard/bookings/types';

/** A car that leaves or comes back. */
export interface Visit {
  id: string;
  carId: string;
  car: string;
  plate: string;
  imageUrl: string | null;
  client: string;
  phone: string;
  startDate: string;
  endDate: string;
  total: number;
  /** Where and at what hour, when the team wrote it: of giving for a car that leaves, of the return for one that comes back. */
  place?: string | null;
  time?: string | null;
}

export interface Agenda {
  pickups: Visit[];
  returns: Visit[];
  late: Visit[];
  next: Visit[];
}

type Row = Pick<Booking, 'id' | 'carId' | 'startDate' | 'endDate' | 'status' | 'totalPrice' | 'givePlace' | 'giveTime' | 'backPlace' | 'backTime'> & {
  car: { brand: string; model: string; licensePlate: string; imageUrl?: string | null };
  customer: { firstName: string; lastName: string; phone: string };
};

const visit = (leaving: boolean) => (b: Row): Visit => ({
  id: b.id,
  carId: b.carId,
  car: `${b.car.brand} ${b.car.model}`,
  plate: b.car.licensePlate,
  imageUrl: b.car.imageUrl ?? null,
  client: `${b.customer.firstName} ${b.customer.lastName}`,
  phone: b.customer.phone,
  startDate: b.startDate.slice(0, 10),
  endDate: b.endDate.slice(0, 10),
  total: Number(b.totalPrice),
  place: (leaving ? b.givePlace : b.backPlace) ?? null,
  time: (leaving ? b.giveTime : b.backTime) ?? null,
});

/** What the team has to do on `today` ("2026-12-24"), read from a list of bookings. */
export function agendaOf(bookings: Row[], today: string): Agenda {
  // By day, and inside a day the ones with an hour first, earliest first.
  const by = (pick: (b: Row) => boolean, leaving: boolean) =>
    bookings
      .filter(pick)
      .sort((a, b) => {
        const day = leaving ? a.startDate.slice(0, 10).localeCompare(b.startDate.slice(0, 10)) : a.endDate.slice(0, 10).localeCompare(b.endDate.slice(0, 10));
        return day || ((leaving ? a.giveTime : a.backTime) ?? '99').localeCompare((leaving ? b.giveTime : b.backTime) ?? '99') || a.startDate.localeCompare(b.startDate);
      })
      .map(visit(leaving));
  const out = (b: Row) => b.status === 'ACTIVE' || b.status === 'OVERDUE';
  return {
    pickups: by((b) => b.status === 'APPROVED' && b.startDate.slice(0, 10) <= today, true),
    returns: by((b) => out(b) && b.endDate.slice(0, 10) === today, false),
    late: by((b) => out(b) && b.endDate.slice(0, 10) < today, false),
    next: by((b) => b.status === 'APPROVED' && b.startDate.slice(0, 10) > today, true).slice(0, 4),
  };
}
