/** A repair, and the few stages a person follows. The server knows more of them; here they are told in plain words. */
export interface Part {
  partNumber?: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface Repair {
  id: string;
  orderNumber: string;
  status: string;
  priority: Urgency;
  description: string;
  customerNotes: string | null;
  laborHours: number;
  laborRate: number;
  laborTotal: number;
  partsTotal: number;
  taxAmount: number;
  totalAmount: number;
  lineItems: Part[] | null;
  verificationNotes: string | null;
  createdAt: string;
  completedAt: string | null;
  vehicleId: string | null;
  fleetCarId: string | null;
  vehicle?: { id: string; brand: string; model: string; year: number | null } | null;
  fleetCar?: { id: string; brand: string; model: string; licensePlate: string; imageUrl: string | null } | null;
}

export type Urgency = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export const URGENCY: Record<Urgency, string> = { LOW: 'Can wait', MEDIUM: 'Normal', HIGH: 'Soon', URGENT: 'Urgent' };

export type Group = 'TODO' | 'WORK' | 'PARTS' | 'DONE';
interface Stage {
  word: string;
  group: Group;
  color: string;
}
const todo = 'bg-surface-raised text-foreground';
const work = 'bg-info/10 text-info';
const done = 'bg-success/10 text-success';
export const STAGE: Record<string, Stage> = {
  DRAFT: { word: 'New repair', group: 'TODO', color: todo },
  AWAITING_APPROVAL: { word: 'Waiting for the client', group: 'TODO', color: 'bg-warning/10 text-warning' },
  APPROVED: { word: 'The client said yes', group: 'TODO', color: done },
  SCHEDULED: { word: 'Repair planned', group: 'TODO', color: todo },
  IN_PROGRESS: { word: 'In progress', group: 'WORK', color: work },
  WAITING_FOR_PARTS: { word: 'Waiting for parts', group: 'PARTS', color: 'bg-warning/10 text-warning' },
  BLOCKED: { word: 'On hold', group: 'PARTS', color: 'bg-warning/10 text-warning' },
  READY_FOR_QUALITY_CHECK: { word: 'Final check', group: 'WORK', color: 'bg-primary/10 text-primary' },
  QUALITY_CHECK: { word: 'Final check', group: 'WORK', color: 'bg-primary/10 text-primary' },
  COMPLETED: { word: 'Repair finished', group: 'DONE', color: done },
  INVOICED: { word: 'Repair finished', group: 'DONE', color: done },
  CANCELLED: { word: 'Repair cancelled', group: 'DONE', color: 'bg-surface-raised text-text-muted' },
};
export const stageOf = (status: string): Stage => STAGE[status] ?? STAGE.DRAFT;
export const isOpen = (r: Repair) => stageOf(r.status).group !== 'DONE';

/** What to press next. `check` opens the final check, `price` the link for the client; the rest moves the repair. */
export type Step = { word: string; to: string } | { word: string; open: 'check' | 'price' };
export function nextSteps(r: Pick<Repair, 'status' | 'fleetCarId'>): Step[] {
  const start: Step = { word: 'Start the work', to: 'IN_PROGRESS' };
  switch (r.status) {
    case 'DRAFT':
      return r.fleetCarId ? [start] : [{ word: 'Send the price', open: 'price' }, { word: 'The client said yes', to: 'APPROVED' }];
    case 'AWAITING_APPROVAL':
      return [{ word: 'The client said yes', to: 'APPROVED' }, { word: 'Send the price', open: 'price' }];
    case 'APPROVED':
    case 'SCHEDULED':
      return [start];
    case 'IN_PROGRESS':
      return [{ word: 'The work is done', open: 'check' }, { word: 'A part is missing', to: 'WAITING_FOR_PARTS' }];
    case 'WAITING_FOR_PARTS':
    case 'BLOCKED':
      return [{ word: 'Go on with the work', to: 'IN_PROGRESS' }];
    case 'READY_FOR_QUALITY_CHECK':
    case 'QUALITY_CHECK':
      return [{ word: 'Final check', open: 'check' }];
    default:
      return [];
  }
}

export const carName = (r: Repair) => (r.fleetCar ? `${r.fleetCar.brand} ${r.fleetCar.model}` : r.vehicle ? `${r.vehicle.brand} ${r.vehicle.model}` : '');

/** The same sum as the server, to show it while the person writes. */
export function priceOf(hours: number, rate: number, parts: Part[], vatRate: number) {
  const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const work = cents(hours * rate);
  const pieces = cents(parts.reduce((sum, p) => sum + cents(p.quantity * p.unitPrice), 0));
  const vat = cents(((work + pieces) * vatRate) / 100);
  return { work, pieces, vat, total: cents(work + pieces + vat) };
}
