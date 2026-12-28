export interface Waiting {
  id: string;
  customerName: string;
  customerPhone: string;
  requestedCarType: string;
  requestedStartDate: string;
  requestedEndDate: string;
  potentialRevenue: number;
  status: 'WAITING' | 'RECOVERED' | 'LOST';
  /** Cars that fit and are free on all the wanted days. null: these days are over. */
  freeCars: number | null;
}
