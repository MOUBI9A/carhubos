/**
 * The lines of letters at the bottom of a passport or on the back of an identity card
 * ("machine readable zone", ICAO 9303). Each number in them is followed by a check digit:
 * when the camera reads one letter wrong, the check digit does not fit and we know it.
 * So this code gives a result only when the checks fit; it never guesses a number.
 */
export interface ReadDocument {
  kind: 'PASSPORT' | 'CIN';
  /** The number to write in the contract: the passport number, or the number of the identity card. */
  number: string;
  firstName: string;
  lastName: string;
  /** Three letters, as written in the document: MAR, FRA, ESP… */
  nationality: string;
  birth: string | null;
  expiry: string | null;
  /** Every check digit fits, also the one over the whole zone. */
  sure: boolean;
  /** An identity card can carry a second number: the person chooses when we took the wrong one. */
  otherNumber?: string;
  /** The names have no check digit. True when two looks read the very same names. */
  namesTwice: boolean;
}

const VALUE = (c: string) => (c === '<' ? 0 : c >= '0' && c <= '9' ? Number(c) : c.charCodeAt(0) - 55);
export function checkDigit(text: string): string {
  const weights = [7, 3, 1];
  return String([...text].reduce((sum, c, i) => sum + VALUE(c) * weights[i % 3], 0) % 10);
}

/** Letters and digits a camera mixes up. */
const AS_DIGIT: Record<string, string> = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8' };
const AS_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B' };
const digits = (text: string) => [...text].map((c) => AS_DIGIT[c] ?? c).join('');
const letters = (text: string) => [...text].map((c) => AS_LETTER[c] ?? c).join('');

/**
 * A number with letters and digits whose check does not fit: try the look-alikes, one or two at a time.
 * Only one answer may fit; with two possible answers we do not choose.
 */
function repair(text: string, fits: (candidate: string) => boolean): string | null {
  if (fits(text)) return text;
  const swaps = [...text].map((c) => AS_DIGIT[c] ?? AS_LETTER[c] ?? null);
  const places = swaps.flatMap((s, i) => (s ? [i] : []));
  const found = new Set<string>();
  const put = (base: string, i: number) => base.slice(0, i) + swaps[i] + base.slice(i + 1);
  for (const a of places) {
    const one = put(text, a);
    if (fits(one)) found.add(one);
    for (const b of places) if (b > a && fits(put(one, b))) found.add(put(one, b));
  }
  return found.size === 1 ? [...found][0] : null;
}

function date(yymmdd: string, future: boolean, now: Date): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = yymmdd.slice(2, 4);
  const dd = yymmdd.slice(4, 6);
  const thisYear = now.getFullYear() % 100;
  // A day of birth is in the past; a last day of use is in this century.
  const year = future || yy <= thisYear ? 2000 + yy : 1900 + yy;
  const day = `${year}-${mm}-${dd}`;
  return Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31 ? day : null;
}

const nice = (words: string) =>
  words
    .split(/<+|\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');

function names(field: string): { lastName: string; firstName: string } {
  // A camera often reads the "<" that fill the end of the line as the same letter again and again.
  const clean = letters(field).replace(/([A-Z])\1{3,}$/, '').replace(/<+$/, '');
  const [last = '', first = ''] = clean.split('<<');
  return { lastName: nice(last), firstName: nice(first) };
}

/** A check digit read as a look-alike letter is still a digit. */
const digit = (c: string) => AS_DIGIT[c] ?? c;
const sized = (line: string, size: number) => line.slice(0, size).padEnd(size, '<');

/** Where each thing is written: [line, from, to]. The three shapes of the standard. */
type Span = readonly [line: number, from: number, to: number];
interface Shape {
  kind: ReadDocument['kind'];
  lines: number;
  size: number;
  number: Span;
  birth: Span;
  expiry: Span;
  nationality: Span;
  names: Span;
  /** Identity card on three lines: a second number, right after the first. */
  second?: Span;
  /** What comes after the dates, and the digit that checks the whole zone. */
  rest: Span;
  whole: readonly [line: number, at: number];
}
const PASSPORT: Shape = { kind: 'PASSPORT', lines: 2, size: 44, names: [0, 5, 44], number: [1, 0, 9], nationality: [1, 10, 13], birth: [1, 13, 19], expiry: [1, 21, 27], rest: [1, 28, 43], whole: [1, 43] };
const CARD_2: Shape = { kind: 'CIN', lines: 2, size: 36, names: [0, 5, 36], number: [1, 0, 9], nationality: [1, 10, 13], birth: [1, 13, 19], expiry: [1, 21, 27], rest: [1, 28, 35], whole: [1, 35] };
const CARD_3: Shape = { kind: 'CIN', lines: 3, size: 30, number: [0, 5, 14], second: [0, 15, 30], birth: [1, 0, 6], expiry: [1, 8, 14], nationality: [1, 15, 18], rest: [1, 18, 29], whole: [1, 29], names: [2, 0, 30] };

/** One reading of the zone: for each line, the ways it can be cut to its size (a camera sometimes adds a letter at the start). */
type Block = string[][];

/**
 * A reading program often loses some of the "<" that fill the end of a line, and with them the place of the
 * last digit. That digit is always the last letter of its line, so the line is built again around it.
 */
function whole(line: string, shape: Shape): string {
  const [, from, to] = shape.rest;
  if (line.length >= shape.size) return sized(line, shape.size);
  const tail = line.slice(from);
  const ends = shape.kind === 'PASSPORT' ? /^<*(\d)(\d)$/.exec(tail) : /^<*()(\d)$/.exec(tail);
  if (!ends) return sized(line, shape.size);
  return line.slice(0, from) + (ends[1] ? '<'.repeat(to - from - 1) + ends[1] : '<'.repeat(to - from)) + ends[2];
}

function ways(line: string, size: number): string[] {
  const out = [sized(line, size)];
  if (line.length > size) out.push(sized(line.slice(1), size), sized(line[0] + line.slice(2), size));
  return [...new Set(out)];
}

/** Lines that can belong to the zone: only capital letters, digits and "<". */
function zoneLines(text: string): string[] {
  return text
    .toUpperCase()
    .split(/\r?\n/)
    .map((l) => l.replace(/[\s.,'`´‘’"|]/g, '').replace(/[«‹({\[]/g, '<'))
    .filter((l) => l.length >= 10 && /^[A-Z0-9<]+$/.test(l));
}

const D = '[0-9OQDILZSGB]';
/** The line with the two dates has a shape no other line of a document has: it tells where the zone is. */
const DATE_LINE = new RegExp(`${D}{7}[MFX<]${D}{7}`);
function blocks(text: string, shape: Shape): Block[] {
  const lines = zoneLines(text);
  const out: Block[] = [];
  const dates = shape.birth[0];
  for (let i = 0; i + shape.lines <= lines.length; i++) {
    const group = lines.slice(i, i + shape.lines);
    if (group.some((l) => l.length > shape.size + 3)) continue;
    const start = ways(group[dates], shape.size).some((w) => DATE_LINE.exec(w)?.index === shape.birth[1]);
    // Names are two words or more with "<<" between; the first line of a passport starts with P.
    const named = group[shape.names[0]].includes('<<') || /^[A-Z<]+$/.test(group[shape.names[0]]);
    if (!start || !named || group[dates].length < shape.expiry[2] + 1) continue;
    if ((shape.kind === 'PASSPORT') !== /^P[A-Z<]/.test(group[0]) && shape.lines === 2) continue;
    out.push(group.map((l, n) => (n === shape.whole[0] ? [...new Set([whole(l, shape), ...ways(l, shape.size)])] : ways(l, shape.size))));
  }
  return out;
}

const cut = (line: string, [, from, to]: Span) => line.slice(from, to);

/**
 * The camera looks more than one time (the whole photo, then its lower half bigger). Each number has its own
 * check digit, so each one is taken from the look where its check fits; a number whose check never fits stops everything.
 */
function fromBlocks(all: Block[], shape: Shape, now: Date): ReadDocument | null {
  const each = function* (line: number) {
    for (const block of all) for (const way of block[line]) yield way;
  };
  const checked = (span: Span, numbersOnly: boolean): { value: string; check: string; line: string } | null => {
    for (const line of each(span[0])) {
      const raw = cut(line, span);
      const check = digit(line[span[2]]);
      const value = numbersOnly ? (checkDigit(digits(raw)) === check ? digits(raw) : null) : repair(raw, (n) => checkDigit(n) === check);
      if (value) return { value, check, line };
    }
    return null;
  };
  const number = checked(shape.number, false);
  const birth = checked(shape.birth, true);
  const expiry = checked(shape.expiry, true);
  if (!number || !birth || !expiry) return null;

  // The names have no check digit: the reading seen most often wins, the first one when they all differ.
  const seen = [...each(shape.names[0])].map((line) => names(cut(line, shape.names)));
  const count = (n: { lastName: string; firstName: string }) => seen.filter((x) => x.lastName === n.lastName && x.firstName === n.firstName).length;
  const who = seen.filter((n) => n.lastName || n.firstName).sort((x, y) => count(y) - count(x))[0];
  if (!who) return null;

  // The digit over the whole zone: with it, the second number of an identity card can be trusted too.
  let second: string | null = null;
  let sure = false;
  const seconds = shape.second ? [...new Set([...each(shape.second[0])].map((line) => cut(line, shape.second!)))] : [''];
  search: for (const line of each(shape.whole[0])) {
    const wholeCheck = digit(line[shape.whole[1]]);
    for (const restLine of each(shape.rest[0])) {
      for (const mid of seconds) {
        const fits = (m: string) => checkDigit(number.value + number.check + m + birth.value + birth.check + expiry.value + expiry.check + cut(restLine, shape.rest)) === wholeCheck;
        const good = shape.second ? repair(mid, fits) : fits('') ? '' : null;
        if (good !== null) {
          second = good;
          sure = true;
          break search;
        }
      }
    }
  }

  const own = number.value.replace(/</g, '');
  // Without the digit over the whole zone, the second number is believed only when two looks read the very same letters.
  const twice = shape.second ? all.map((block) => cut(block[shape.second![0]][0], shape.second!)).find((x, i, list) => list.indexOf(x) !== i) : undefined;
  const other = (second ?? twice ?? '').replace(/</g, '');
  // An identity card can carry two numbers: the one of the card and the one of the person. In Morocco the one people
  // write in a contract looks like "BE812345": when the second number looks like that, we take it and keep the other near.
  const person = /^[A-Z]{1,2}\d{3,7}$/.test(other);
  return {
    kind: shape.kind,
    number: person ? other : own,
    ...(person ? { otherNumber: own } : {}),
    ...who,
    namesTwice: count(who) >= 2,
    nationality: letters(cut(birth.line, shape.nationality)).replace(/</g, ''),
    birth: date(birth.value, false, now),
    expiry: date(expiry.value, true, now),
    sure,
  };
}

/**
 * Reads the zone out of everything the camera saw, in one look or in several looks at the same document.
 * `null`: no zone, or a number whose check digit does not fit.
 */
export function readZone(seen: string | string[], now = new Date()): ReadDocument | null {
  const texts = [seen].flat();
  let best: ReadDocument | null = null;
  for (const shape of [PASSPORT, CARD_3, CARD_2]) {
    const all = texts.flatMap((text) => blocks(text, shape));
    if (!all.length) continue;
    const found = fromBlocks(all, shape, now);
    if (found?.sure) return found;
    best ??= found;
  }
  return best;
}

/** The three letters of a document, as the two letters of our list of countries. The ones agencies in Morocco meet most. */
const COUNTRY: Record<string, string> = {
  MAR: 'MA', FRA: 'FR', ESP: 'ES', DEU: 'DE', D: 'DE', ITA: 'IT', BEL: 'BE', NLD: 'NL', PRT: 'PT', GBR: 'GB', IRL: 'IE', CHE: 'CH', AUT: 'AT', SWE: 'SE', NOR: 'NO', DNK: 'DK',
  FIN: 'FI', POL: 'PL', ROU: 'RO', GRC: 'GR', TUR: 'TR', RUS: 'RU', UKR: 'UA', USA: 'US', CAN: 'CA', MEX: 'MX', BRA: 'BR', ARG: 'AR', DZA: 'DZ', TUN: 'TN', LBY: 'LY', EGY: 'EG',
  MRT: 'MR', SEN: 'SN', CIV: 'CI', MLI: 'ML', NGA: 'NG', CMR: 'CM', GAB: 'GA', ZAF: 'ZA', SAU: 'SA', ARE: 'AE', QAT: 'QA', KWT: 'KW', BHR: 'BH', OMN: 'OM', JOR: 'JO', LBN: 'LB',
  ISR: 'IL', CHN: 'CN', JPN: 'JP', KOR: 'KR', IND: 'IN', AUS: 'AU', NZL: 'NZ', LUX: 'LU', CZE: 'CZ', HUN: 'HU', BGR: 'BG', HRV: 'HR', SRB: 'RS',
};
export const countryCode = (threeLetters: string): string | null => COUNTRY[threeLetters] ?? null;
