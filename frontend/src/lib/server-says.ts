import { say } from '@/i18n/store';

/** Sentences of the server that carry a number or a name. */
const WITH_VALUES: [RegExp, string][] = [
  [/^This ID number already belongs to (.+?)\.?$/, 'This ID number already belongs to {name}.'],
  [/^License plate "(.+)" already exists in your fleet\.$/, 'The plate {name} is already in your cars.'],
  [/^A car can have (\d+) photos\.$/, 'A car can have {n} photos.'],
  [/^The client owes ([\d.]+) MAD, not more\.$/, 'The client owes {n} MAD, not more.'],
  [/^The client paid ([\d.]+) MAD, not more\.$/, 'The client paid {n} MAD, not more.'],
  [/^The car left with (\d+) km\. It cannot come back with less\.$/, 'The car left with {n} km. It cannot come back with less.'],
  [/^You can ask for 1 to (\d+) more days\.$/, 'You can ask for 1 to {n} more days.'],
  [/^A rental lasts 1 to (\d+) days\.$/, 'A rental lasts 1 to {n} days.'],
  [/^The client already paid ([\d.]+) MAD\. The price cannot be lower\.$/, 'The client already paid {n} MAD. The price cannot be lower.'],
  [/^Please wait (\d+) seconds before requesting another email\.$/, 'Please wait {n} seconds before requesting another email.'],
  [/^File exceeds the ([\d.]+)MB limit\.$/, 'This file is bigger than {n} MB.'],
];

/** Many sentences that mean the same for the person at the desk. */
const FAMILIES: [RegExp, string][] = [
  [/^Vehicle Hard-Locked/, 'A paper of this car has expired. Renew it first.'],
  [/^Renter Hard-Locked/, 'This client is on the blacklist. A reason is needed to continue.'],
  [/ not found\.?$/i, 'This is not here any more.'],
  [/^ThrottlerException|^Too many requests$/i, 'Too many tries. Wait a minute and try again.'],
  [/must be a valid ISO date$|cannot be negative\.?$|must be non-negative$/, 'Check the details and try again.'],
];

/**
 * The server writes its sentences in English. This says a known one in the language of the reader;
 * `null` means we do not know it (the screen then keeps the sentence of the server).
 */
export function sayServer(message: unknown, locale: string): string | null {
  const text = Array.isArray(message) ? (message.length === 1 ? message[0] : null) : message;
  if (typeof text !== 'string' || !text) return null;
  const known = say(text, locale);
  if (known !== text) return known;
  for (const [pattern, words] of WITH_VALUES) {
    const found = pattern.exec(text);
    if (found) return say(words, locale).replace(/\{n\}|\{name\}/, found[1]);
  }
  const family = FAMILIES.find(([pattern]) => pattern.test(text));
  return family ? say(family[1], locale) : null;
}

type Answer = { message?: unknown; rawMessage?: unknown };
/** For code that must read the sentence of the server itself, whatever the language of the reader. */
export const rawMessage = (err: unknown): unknown => {
  const data = (err as { response?: { data?: Answer } } | undefined)?.response?.data;
  return data?.rawMessage ?? data?.message;
};
