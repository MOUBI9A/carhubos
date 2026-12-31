/** Shared by the marketplace (/cars) and the websites of the agencies (/agency/…). */

import { rightCount } from '@/i18n/count';
import type { PriceRules } from './price';

export type CarKind = 'CITY' | 'SEDAN' | 'SUV' | 'VAN' | 'LUXURY';

export interface Stars {
  average: number;
  count: number;
}

export interface MarketCar {
  id: string;
  brand: string;
  model: string;
  year: number;
  photos: string[];
  category: CarKind;
  seats: number | null;
  fuelType: string;
  gearbox: string;
  pricePerDay: number;
  /** For the chosen days. */
  total: number;
  /** % less because the rental is long; 0 = nothing. */
  off?: number;
  agency: { name: string; slug: string; city: string; logoUrl: string | null; isDemo: boolean; stars?: Stars };
}

export interface MarketResult {
  from: string;
  to: string;
  days: number;
  total: number;
  page: number;
  pages: number;
  items: MarketCar[];
  cities: { name: string; count: number }[];
  types: { type: CarKind; count: number }[];
  agencies: number;
}

export interface AgencySite {
  name: string;
  slug: string;
  /** The address people see and share: atlas-rent.carhub.codes, or the own domain. */
  url: string;
  /** The plan lets the website leave out our name. */
  hideBrand?: boolean;
  /** On the page of one car. */
  stars?: Stars;
  /** On the first page of the website. */
  reviews?: Stars & { items: { id: string; rating: number; comment: string | null; name: string; answeredAt: string; reply: string | null; car: string }[] };
  city: string;
  address: string | null;
  businessPhone: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  tagline: string | null;
  about: string | null;
  siteColor: string;
  openDays: number[];
  openFrom: string;
  openTo: string;
  services: string[];
  minAge: number | null;
  licenseYears: number | null;
  instagram: string | null;
  facebook: string | null;
  tiktok: string | null;
  isDemo: boolean;
  onMarket: boolean;
  language: string;
  cars?: number;
  fromPrice?: number | null;
}

export interface CarPageData extends Omit<MarketCar, 'agency'> {
  rules: PriceRules;
  from: string;
  to: string;
  days: number;
  free: boolean;
  busy: { from: string; to: string }[];
  agency: AgencySite;
}

export const KIND_WORD: Record<CarKind, string> = {
  CITY: 'Small car',
  SEDAN: 'Sedan',
  SUV: 'SUV',
  VAN: 'Van',
  LUXURY: 'Luxury',
};

export const SERVICE_WORD: Record<string, string> = {
  AIRPORT: 'We bring the car to the airport',
  HOTEL: 'We bring the car to your home or hotel',
  OPEN_24H: 'Open day and night',
  ASSISTANCE: 'Help on the road, day and night',
  CHILD_SEAT: 'Child seat',
  SECOND_DRIVER: 'A second driver is possible',
  NO_KM_LIMIT: 'No kilometer limit',
  INSURANCE: 'Insurance included',
  CARD: 'You can pay by card',
  DRIVER: 'Car with a driver',
};

/** Every colour is dark enough for white words on it. */
export const SITE_COLOR: Record<string, { hex: string; word: string }> = {
  violet: { hex: '#6a3cc8', word: 'Violet' },
  blue: { hex: '#1f5fbf', word: 'Blue' },
  green: { hex: '#1d7a50', word: 'Green' },
  red: { hex: '#b5302a', word: 'Red' },
  orange: { hex: '#b2520c', word: 'Orange' },
  black: { hex: '#24232c', word: 'Black' },
};
export const siteColor = (name?: string | null) => (SITE_COLOR[name ?? ''] ?? SITE_COLOR.violet).hex;

const ARABIC_CITY: Record<string, string> = {
  agadir: 'أكادير', 'al hoceima': 'الحسيمة', 'beni mellal': 'بني ملال', berkane: 'بركان', berrechid: 'برشيد', bouskoura: 'بوسكورة',
  casablanca: 'الدار البيضاء', dakhla: 'الداخلة', 'el jadida': 'الجديدة', errachidia: 'الرشيدية', essaouira: 'الصويرة', fes: 'فاس',
  guelmim: 'كلميم', ifrane: 'إفران', kenitra: 'القنيطرة', khouribga: 'خريبكة', laayoune: 'العيون', larache: 'العرائش', marrakech: 'مراكش',
  meknes: 'مكناس', mohammedia: 'المحمدية', nador: 'الناظور', ouarzazate: 'ورزازات', oujda: 'وجدة', rabat: 'الرباط', safi: 'آسفي',
  sale: 'سلا', settat: 'سطات', tanger: 'طنجة', taza: 'تازة', temara: 'تمارة', tetouan: 'تطوان', tiznit: 'تزنيت',
};
/** The cities offered in a form; the agency can write any other. */
export const CITIES = [
  'Agadir', 'Al Hoceima', 'Beni Mellal', 'Berkane', 'Berrechid', 'Bouskoura', 'Casablanca', 'Dakhla', 'El Jadida', 'Errachidia',
  'Essaouira', 'Fès', 'Guelmim', 'Ifrane', 'Kénitra', 'Khouribga', 'Laâyoune', 'Larache', 'Marrakech', 'Meknès', 'Mohammedia', 'Nador',
  'Ouarzazate', 'Oujda', 'Rabat', 'Safi', 'Salé', 'Settat', 'Tanger', 'Taza', 'Témara', 'Tétouan', 'Tiznit',
];
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
export const cityName = (city: string, locale: string) => (locale === 'ar' ? ARABIC_CITY[plain(city)] : undefined) ?? city;

/** WhatsApp wants the number with the country code and without "+". 06… is Morocco. */
export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '').replace(/^00/, '').replace(/^0(?=\d{9}$)/, '212');
  return digits.length >= 10 ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
}
/** "+212 6 12 34 56 78": easy to read, and right from every country. */
export function showPhone(phone: string): string {
  const own = phone.replace(/\D/g, '').replace(/^00/, '').match(/^(?:212)?0?([5-8])(\d\d)(\d\d)(\d\d)(\d\d)$/);
  return own ? `+212 ${own.slice(1).join(' ')}` : phone;
}
export const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

const isNumber = (v: string | number | undefined) => typeof v === 'number' || (typeof v === 'string' && v.length < 16 && /^\d[\d.,\s]*$/.test(v));
/** Fills "{name} rents cars in {city}". */
export const fill = (text: string, values: Record<string, string | number>) =>
  // Numbers first, then names: a name that a person wrote is never read or changed by rightCount.
  rightCount(text.replace(/\{(\w+)\}/g, (all, key: string) => (isNumber(values[key]) ? String(values[key]) : all)))
    .replace(/\{(\w+)\}/g, (all, key: string) => String(values[key] ?? all));

/** The words an agency did not write yet are written for it, in the language of the visitor. */
export const autoTagline = 'Rent a car in {city}';
export const autoAbout =
  '{name} rents cars in {city}. Choose your days and your car, then leave your phone number. The agency calls you to confirm. You pay when you take the car.';

const DAY_MS = 86_400_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
/** The day in Morocco, where the cars are. */
export const todayInMorocco = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());

/** A car that comes back in the morning can leave again the same day. */
export const isBusy = (busy: { from: string; to: string }[], from: string, to: string) => busy.some((b) => b.from < to && b.to > from);

export const stayQuery = (stay: { from: string; to: string }) => `from=${stay.from}&to=${stay.to}`;


