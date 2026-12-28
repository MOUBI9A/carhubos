import type { Prisma } from '@prisma/client';

const MAX_WORDS = 5;
const has = (w: string) => ({ contains: w, mode: 'insensitive' as const });

export const wordsOf = (text: string) => text.trim().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);

/** "06 12 34 56" and "+212 612…" are the same phone: only the part that never changes. Empty when it is not a phone. */
export function phoneDigits(text: string): string {
  if (!/^[+\d\s().-]{4,}$/.test(text.trim())) return '';
  const digits = text.replace(/\D/g, '').replace(/^(?:00)?212|^0/, '');
  return digits.length >= 4 ? digits : '';
}

export const carWord = (w: string): Prisma.CarWhereInput[] => [{ brand: has(w) }, { model: has(w) }, { licensePlate: has(w) }, ...(/^(19|20)\d\d$/.test(w) ? [{ year: Number(w) }] : [])];
export const personWord = (w: string): Prisma.CustomerWhereInput[] => [{ firstName: has(w) }, { lastName: has(w) }, { phone: { contains: w } }, { email: has(w) }, { identityNumber: has(w) }];

/** Every word must be found somewhere, in any order: "alami meryem", "logan 2024", "06 12 34". */
export const carsLike = (text: string): Prisma.CarWhereInput => ({ AND: wordsOf(text).map((w) => ({ OR: carWord(w) })) });
export function peopleLike(text: string): Prisma.CustomerWhereInput {
  const phone = phoneDigits(text);
  return { OR: [{ AND: wordsOf(text).map((w) => ({ OR: personWord(w) })) }, ...(phone ? [{ phone: { contains: phone } }] : [])] };
}
