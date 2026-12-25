import { BadRequestException } from '@nestjs/common';

export const DAY_MS = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Rentals are planned per day; "today" is the day in Morocco. */
export const today = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(now);

export const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
export const addDays = (day: string, n: number) => new Date(toDate(day).getTime() + n * DAY_MS).toISOString().slice(0, 10);

const valid = (day?: string): day is string => !!day && DAY.test(day) && toDate(day).toString() !== 'Invalid Date' && toDate(day).toISOString().slice(0, 10) === day;

export interface Stay {
  from: string;
  to: string;
  days: number;
  start: Date;
  end: Date;
}

/** For a page: impossible days are quietly replaced, so an old shared link still works. Default: tomorrow, 3 days. */
export function readStay(from?: string, to?: string, now = new Date()): Stay {
  const first = today(now);
  let a = valid(from) && from >= first ? from : addDays(first, 1);
  if (a > addDays(first, 365)) a = addDays(first, 1);
  const b = valid(to) && to > a && to <= addDays(a, 90) ? to : addDays(a, 3);
  return build(a, b);
}

/** For a request: impossible days are an error. */
export function checkStay(from: string, to: string, now = new Date()): Stay {
  const first = today(now);
  if (!valid(from) || !valid(to) || from < first || to <= from || from > addDays(first, 365) || to > addDays(from, 90)) {
    throw new BadRequestException('Choose the day the car leaves and the day it comes back.');
  }
  return build(from, to);
}

function build(from: string, to: string): Stay {
  const start = toDate(from);
  const end = toDate(to);
  return { from, to, start, end, days: Math.round((end.getTime() - start.getTime()) / DAY_MS) };
}
