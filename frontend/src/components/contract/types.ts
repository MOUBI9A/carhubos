export interface ContractData {
  v: 1;
  locale: 'fr' | 'ar' | 'en';
  ref: string;
  madeOn: string;
  agency: { name: string; address: string | null; phone: string | null; ice: string | null; logoUrl: string | null };
  client: string;
  car: string;
  sections: { title: string; rows: { label: string; value: string; strong?: boolean; empty?: string }[] }[];
  terms: string[];
}

export interface ContractView {
  id: string;
  bookingId: string;
  status: 'DRAFT' | 'SENT' | 'SIGNED' | 'EXPIRED';
  signedAt: string | null;
  signerName: string | null;
  /** The private page for the client; it works for 30 days. */
  link: string | null;
  data: ContractData;
}
