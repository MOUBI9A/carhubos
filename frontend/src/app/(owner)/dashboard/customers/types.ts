// ── Customers domain types (mirror backend Prisma shapes) ─────────────

export type CustomerStatus = 'ACTIVE' | 'BLACKLISTED';
export type IdentityType = 'CIN' | 'PASSPORT';

export interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone: string;
  identityType: IdentityType;
  identityNumber: string;
  nationality: string;
  licenceNumber?: string | null;
  address?: string | null;
  birthDate?: string | null;
  offersOk?: boolean | null;
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
  _count?: { bookings: number; oldRentals?: number };
}

export interface CustomerDocument {
  id: string;
  type: string; // DRIVING_LICENSE, CIN_FRONT, CIN_BACK, PASSPORT
  expiryDate?: string | null;
  createdAt: string;
}

export interface CustomerBooking {
  id: string;
  startDate: string;
  endDate: string;
  totalPrice: number;
  status: string;
  createdAt: string;
  car: { id: string; brand: string; model: string; licensePlate: string; imageUrl?: string | null };
  accidents?: {
    id: string;
    occurredAt: string;
    severity: string;
    status: string;
    description: string;
    estimatedCost: number | null;
  }[];
}

/** A rental from the years before CarHub. */
export interface OldRental {
  id: string;
  car: string;
  startDate: string;
  endDate: string | null;
  price: number | string | null;
  contractNumber: string | null;
  note: string | null;
  hasPaper: boolean;
  /** Only in the list of the agency; on the page of a client everybody knows who it is. */
  customer?: { id: string; firstName: string; lastName: string; phone: string };
}

export interface CustomerDetail extends Omit<Customer, '_count'> {
  bookings: CustomerBooking[];
  oldRentals: OldRental[];
  documents: CustomerDocument[];
  /** The CarHub account of the client, when there is one. */
  userId?: string | null;
  /** Only for people who see the money of the agency. */
  lifetimeSpend?: number;
}

// ── Style maps & helpers ──────────────────────────────────────────────

export const CUSTOMER_STATUS_STYLES: Record<
  CustomerStatus,
  { chip: string; dot: string }
> = {
  ACTIVE: {
    chip: 'text-success bg-success/10 border-success/20',
    dot: 'bg-success',
  },
  BLACKLISTED: {
    chip: 'text-danger bg-danger/10 border-danger/20',
    dot: 'bg-danger',
  },
};

export function fullName(c: { firstName: string; lastName: string }): string {
  return `${c.firstName} ${c.lastName}`.trim();
}

export function initials(c: { firstName: string; lastName: string }): string {
  return `${c.firstName[0] ?? ''}${c.lastName[0] ?? ''}`.toUpperCase();
}

