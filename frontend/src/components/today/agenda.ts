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
}

export interface Agenda {
  pickups: Visit[];
  returns: Visit[];
  late: Visit[];
  next: Visit[];
}

type Row = Pick<Booking, 'id' | 'carId' | 'startDate' | 'endDate' | 'status' | 'totalPrice'> & {
  car: { brand: string; model: string; licensePlate: string; imageUrl?: string | null };
  customer: { firstName: string; lastName: string; phone: string };
};

const visit = (b: Row): Visit => ({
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
});

/** What the team has to do on `today` ("2026-12-24"), read from a list of bookings. */
export function agendaOf(bookings: Row[], today: string): Agenda {
  const by = (pick: (b: Row) => boolean) => bookings.filter(pick).sort((a, b) => a.startDate.localeCompare(b.startDate)).map(visit);
  const out = (b: Row) => b.status === 'ACTIVE' || b.status === 'OVERDUE';
  return {
    pickups: by((b) => b.status === 'APPROVED' && b.startDate.slice(0, 10) <= today),
    returns: by((b) => out(b) && b.endDate.slice(0, 10) === today),
    late: by((b) => out(b) && b.endDate.slice(0, 10) < today),
    next: by((b) => b.status === 'APPROVED' && b.startDate.slice(0, 10) > today).slice(0, 4),
  };
}
