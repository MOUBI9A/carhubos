/**
 * The rentals of an agency as a calendar file (.ics) that Google Calendar, the iPhone and Outlook read.
 * Each rental is a day event from the day the car leaves to the day it comes back.
 * Little about the client is written: the first name and one letter, never a phone or an ID.
 */
export interface FeedRental {
  id: string;
  startDate: Date;
  endDate: Date;
  status: string;
  updatedAt?: Date | null;
  car: { brand: string; model: string; licensePlate: string };
  customer: { firstName: string; lastName: string };
  /** Where and at what hour the car is given and taken back, when the team wrote it. */
  givePlace?: string | null;
  giveTime?: string | null;
  backPlace?: string | null;
  backTime?: string | null;
}

type Language = 'fr' | 'ar' | 'en';

const STATUS: Record<string, Record<Language, string>> = {
  REQUESTED: { fr: 'À accepter', ar: 'للقبول', en: 'To accept' },
  APPROVED: { fr: 'Confirmée', ar: 'مؤكد', en: 'Confirmed' },
  ACTIVE: { fr: 'En location', ar: 'مكراة', en: 'With the client' },
  OVERDUE: { fr: 'En retard', ar: 'متأخر', en: 'Late' },
  COMPLETED: { fr: 'Terminée', ar: 'انتهى', en: 'Finished' },
};

// French puts a space before the two points.
const GIVE: Record<Language, string> = { fr: 'Remise\u00a0', ar: 'التسليم', en: 'Car given' };
const BACK: Record<Language, string> = { fr: 'Retour\u00a0', ar: 'الإرجاع', en: 'Car back' };
const line = (word: string, time?: string | null, place?: string | null) => {
  const what = [time, place].filter(Boolean).join(', ');
  return what ? `\n${word}: ${what}` : '';
};

/** In a calendar file a comma, a semicolon and a new line have a meaning of their own. */
const text = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const day = (date: Date) => date.toISOString().slice(0, 10).replace(/-/g, '');
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const nextDay = (date: Date) => new Date(date.getTime() + 86_400_000);

/** No line longer than 75 bytes: the rest goes on the next line, after one space. */
export function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const letter of line) {
    const bytes = Buffer.byteLength(letter);
    if (size + bytes > (out.length ? 74 : 75)) {
      out.push(part);
      part = '';
      size = 0;
    }
    part += letter;
    size += bytes;
  }
  out.push(part);
  return out.join('\r\n ');
}

export function shortName(customer: { firstName: string; lastName: string }): string {
  const first = customer.firstName.trim();
  const letter = [...customer.lastName.trim()][0];
  return letter ? `${first} ${letter.toUpperCase()}.` : first;
}

export function calendarFeed(agencyName: string, rentals: FeedRental[], language: string = 'fr', now = new Date()): string {
  const lang: Language = language === 'ar' || language === 'en' ? language : 'fr';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CarHub//Rentals//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${text(`CarHub, ${agencyName}`)}`,
    'X-WR-TIMEZONE:Africa/Casablanca',
    'X-PUBLISHED-TTL:PT1H',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
  ];
  for (const r of rentals) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${r.id}@carhub.codes`,
      `DTSTAMP:${stamp(r.updatedAt ?? now)}`,
      `DTSTART;VALUE=DATE:${day(r.startDate)}`,
      // The last day is the day the car comes back: it is part of the event.
      `DTEND;VALUE=DATE:${day(nextDay(r.endDate))}`,
      `SUMMARY:${text(`${r.car.brand} ${r.car.model}, ${shortName(r.customer)}`)}`,
      `DESCRIPTION:${text(`${r.car.licensePlate}\n${STATUS[r.status]?.[lang] ?? r.status}${line(GIVE[lang], r.giveTime, r.givePlace)}${line(BACK[lang], r.backTime, r.backPlace)}`)}`,
      ...(r.givePlace ? [`LOCATION:${text(r.givePlace)}`] : []),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
