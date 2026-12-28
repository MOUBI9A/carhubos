import type { BookingExtra } from '@/lib/extras';

// ── Bookings domain types (mirror backend Prisma shapes) ──────────────

export type BookingStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'ACTIVE'
  | 'OVERDUE'
  | 'COMPLETED'
  | 'CANCELLED';

export interface BookingCar {
  id: string;
  brand: string;
  model: string;
  year: number;
  licensePlate: string;
  imageUrl?: string | null;
  pricePerDay: number;
  status: string;
  mileage?: number;
}

export interface BookingCustomer {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  identityNumber?: string;
  licenceNumber?: string | null;
  address?: string | null;
}

export interface Booking {
  id: string;
  startDate: string;
  endDate: string;
  totalPrice: number;
  depositAmount: number;
  depositStatus: 'PENDING' | 'HELD' | 'RETURNED' | 'CLAIMED';
  depositMethod: string;
  status: BookingStatus;
  contractUrl?: string | null;
  createdAt: string;
  carId: string;
  customerId: string;
  car: BookingCar;
  customer: BookingCustomer;
  /** The client asks to keep the car longer; empty when nobody asked. */
  /** Only a signed contract is listed here. */
  contracts?: { id: string; signedAt: string; signerName: string | null }[];
  /** The bills behind the price; each knows if it is paid. */
  invoices?: { id: string; status: 'DUE' | 'PARTIAL' | 'PAID' | 'CANCELLED' }[];
  /** Costs added to the rental price: child seat, fuel, late days… */
  extras?: BookingExtra[];
  /** The discount of a loyal client or of a gift; it is inside totalPrice. */
  offPercent?: number;
  offWhy?: string | null;
  secondDriver?: string | null;
  secondLicence?: string | null;
  /** Where and at what hour ("14:30") the car is given and taken back. An empty place = at the agency. */
  givePlace?: string | null;
  giveTime?: string | null;
  backPlace?: string | null;
  backTime?: string | null;
  /** A word for the team about this rental. */
  note?: string | null;
  /** What the car showed when it left and when it came back. Fuel: 8 = full. */
  kmOut?: number | null;
  kmIn?: number | null;
  fuelOut?: number | null;
  fuelIn?: number | null;
  extensions?: { id: string; newEndDate: string; extraPrice: number }[];
  /** The check of the car with photos: OUT before the rental, IN after. Only on an opened booking. */
  guardianReports?: { phase: 'OUT' | 'IN'; status: string; mileage: number; fuelLevel: number }[];
}

// ── Lifecycle ─────────────────────────────────────────────────────────

export interface StatusAction {
  to: BookingStatus;
  label: string;
  variant: 'primary' | 'outline' | 'danger';
}

/** Mirrors the backend transition graph — keep in sync with bookings.service. */
export const BOOKING_TRANSITIONS: Record<BookingStatus, StatusAction[]> = {
  REQUESTED: [
    { to: 'APPROVED', label: 'Accept the booking', variant: 'primary' },
    { to: 'CANCELLED', label: 'Cancel the booking', variant: 'danger' },
  ],
  APPROVED: [
    { to: 'ACTIVE', label: 'Give the car to the client', variant: 'primary' },
    { to: 'CANCELLED', label: 'Cancel the booking', variant: 'danger' },
  ],
  ACTIVE: [{ to: 'COMPLETED', label: 'The car is back', variant: 'primary' }],
  // OVERDUE is reached automatically (the hourly cron flips ACTIVE → OVERDUE past
  // the return date), not by a manual button; closing it out charges the late fee.
  OVERDUE: [
    { to: 'COMPLETED', label: 'The car is back', variant: 'primary' },
    { to: 'CANCELLED', label: 'Cancel the booking', variant: 'danger' },
  ],
  COMPLETED: [],
  CANCELLED: [],
};

export const BOOKING_STATUSES: BookingStatus[] = [
  'REQUESTED',
  'APPROVED',
  'ACTIVE',
  'OVERDUE',
  'COMPLETED',
  'CANCELLED',
];

/**
 * chip = label, block = bar in the calendar, dot = legend. Bars have a light tint, a
 * strong edge and normal text, so they read well by day and by night.
 */
export const BOOKING_STATUS_STYLES: Record<
  BookingStatus,
  { chip: string; block: string; dot: string; label: string; help: string }
> = {
  REQUESTED: {
    chip: 'text-warning bg-warning/10',
    block: 'bg-warning/15 border-warning',
    dot: 'bg-warning',
    label: 'To accept',
    help: 'A new booking. Accept it or cancel it.',
  },
  APPROVED: {
    chip: 'text-info bg-info/10',
    block: 'bg-info/15 border-info',
    dot: 'bg-info',
    label: 'Confirmed',
    help: 'The car is kept for this client. It has not left yet.',
  },
  ACTIVE: {
    chip: 'text-primary bg-primary/10',
    block: 'bg-primary/15 border-primary',
    dot: 'bg-primary',
    label: 'On rent',
    help: 'The client has the car now.',
  },
  OVERDUE: {
    chip: 'text-danger bg-danger/10',
    block: 'bg-danger/15 border-danger',
    dot: 'bg-danger',
    label: 'Late',
    help: 'The car should be back already. Call the client.',
  },
  COMPLETED: {
    chip: 'text-success bg-success/10',
    block: 'bg-success/10 border-success/60',
    dot: 'bg-success',
    label: 'Rental finished',
    help: 'The car came back.',
  },
  CANCELLED: {
    chip: 'text-text-muted bg-surface-raised',
    block: 'bg-surface-raised border-border line-through',
    dot: 'bg-text-faint',
    label: 'Cancelled',
    help: 'This booking was cancelled.',
  },
};

// ── Date helpers ──────────────────────────────────────────────────────

export const MS_PER_DAY = 86_400_000;

export function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Billable days, matching backend pricing (ceil of the date diff, min 1). */
export function billableDays(startIso: string, endIso: string): number {
  const diff = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.max(1, Math.ceil(diff / MS_PER_DAY));
}
