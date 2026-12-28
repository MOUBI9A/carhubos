/** Client care: the shapes the server sends (backend/src/care). */
export type AutoKind = 'CHECK_IN' | 'BIRTHDAY' | 'SPECIAL_DAY' | 'COME_BACK' | 'LEVEL';
export interface CareSettings {
  auto: Record<AutoKind, boolean>;
  birthdayOff: number;
  comeBackDays: number;
  comeBackOff: number;
  giftDays: number;
  days: string[];
  ownDays: { name: string; on: string }[];
  loyalty: boolean;
  levels: { rentals: number; off: number }[];
}
export interface Offer {
  id: string;
  text: string;
  percent: number;
  until: string | null;
  group: string;
  stoppedAt: string | null;
  createdAt: string;
  sent: number;
  waiting: number;
  rentals: number;
}
export interface CareOverview {
  settings: CareSettings;
  clients: number;
  rented: number;
  cameBack: number;
  saidYes: number;
  away: number;
  levels: number[];
  birthdays: { id: string; name: string; md: string; yes: boolean | null }[];
  sent: { email: number; whatsapp: number; call: number };
  waiting: { email: number; whatsapp: number };
  discounts: number;
  campaigns: Offer[];
  emailsADay: number;
}
export interface Benefit {
  percent: number;
  why: string | null;
  rentals: number;
  level: number;
  levelOff: number;
  next: { rentals: number; off: number } | null;
  gift: { percent: number; until: string; why: string } | null;
}
export interface Contact {
  id: string;
  kind: string;
  channel: 'EMAIL' | 'WHATSAPP' | 'CALL' | 'NOTE';
  state: 'DONE' | 'WAITING';
  text: string | null;
  percent: number | null;
  by: string | null;
  at: string;
}
export interface ClientCare {
  benefit: Benefit;
  birthDate: string | null;
  offersOk: boolean | null;
  offersBy: 'CLIENT' | 'DESK' | null;
  loyalty: boolean;
  history: Contact[];
}

/** Why a client pays less. */
export const WHY: Record<string, string> = { LEVEL: 'loyal client', BIRTHDAY: 'birthday gift', COME_BACK: '“come back” gift', OFFER: 'offer', HAND: 'gift' };

export const DAY_NAME: Record<string, string> = { NEW_YEAR: 'New year', AMAZIGH_YEAR: 'Amazigh new year', RAMADAN: 'Start of Ramadan', EID_FITR: 'Eid al-Fitr', EID_ADHA: 'Eid al-Adha', SUMMER: 'Before the summer' };

/** What a line of the history says. */
export const CONTACT: Record<string, string> = {
  CHECK_IN: 'Asked if the car is OK', BIRTHDAY: 'Birthday wish', SPECIAL_DAY: 'Special day', COME_BACK: '“We miss you” message', LEVEL: 'Thank you for the loyalty', OFFER: 'Offer',
  CALL: 'Phone call', NOTE: 'Note', CONFIRM: 'Booking confirmed', PICKUP: 'Reminder to take the car', RETURN: 'Reminder to bring the car back', LATE: 'The car is late', THANKS: 'Thank you message',
};
export const GROUPS: { id: string; name: string; help: string }[] = [
  { id: 'ALL', name: 'Everybody', help: 'All clients who said yes to offers' },
  { id: 'REGULAR', name: 'Loyal clients', help: '3 rentals or more' },
  { id: 'AWAY', name: 'Clients who do not come any more', help: 'No rental for a long time' },
  { id: 'NEW', name: 'Clients with one rental', help: 'They know you, but they came only one time' },
];

/** The same rule as the server (backend/src/care/rules.ts): whole dirhams. */
export const lessOff = (total: number, percent: number) => (percent > 0 ? Math.max(1, Math.round((total * (100 - percent)) / 100)) : total);
