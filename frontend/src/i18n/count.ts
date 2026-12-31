/**
 * Arabic says "3 أيام" but "15 يومًا" and "100 يوم". Our texts are written for the small
 * numbers; this puts the right word after the number. Other languages pass unchanged.
 */
const WORDS: [few: string, many: string, hundred: string][] = [
  ['أيام', 'يومًا', 'يوم'],
  ['أشهر', 'شهرًا', 'شهر'],
  ['سنوات', 'سنة', 'سنة'],
  ['دقائق', 'دقيقة', 'دقيقة'],
  ['ثوانٍ', 'ثانية', 'ثانية'],
  ['سيارات', 'سيارة', 'سيارة'],
  ['زبائن', 'زبونًا', 'زبون'],
  ['وكالات', 'وكالة', 'وكالة'],
  ['حجوزات', 'حجزًا', 'حجز'],
  ['طلبات', 'طلبًا', 'طلب'],
  ['أشخاص', 'شخصًا', 'شخص'],
  ['مقاعد', 'مقعدًا', 'مقعد'],
  ['رسائل', 'رسالة', 'رسالة'],
  ['صور', 'صورة', 'صورة'],
  ['شاشات', 'شاشة', 'شاشة'],
  ['أسطر', 'سطرًا', 'سطر'],
  ['مهام', 'مهمة', 'مهمة'],
  ['عمليات كراء', 'عملية كراء', 'عملية كراء'],
];
const FORMS = new Map(WORDS.flatMap((w) => w.map((form) => [form, w] as const)));
const END = '(?![\\u0621-\\u0652])';
// At most 15 signs in a number: with no limit, a name made of 50,000 digits kept the server busy for seconds.
const AFTER_A_NUMBER = new RegExp(`(\\d[\\d.,\\u00a0\\u202f]{0,14})([ \\u00a0])(${[...FORMS.keys()].sort((a, b) => b.length - a.length).join('|')})${END}`, 'g');

export function rightCount(text: string): string {
  if (!/[\u0621-\u064A]/.test(text)) return text;
  return text.replace(AFTER_A_NUMBER, (all, digits: string, space: string, word: string) => {
    if (/[.,]\d{1,2}$/.test(digits)) return all; // 2.5: not a count
    const n = Number(digits.replace(/\D/g, ''));
    const [few, many, hundred] = FORMS.get(word)!;
    const last = n % 100;
    const right = last >= 3 && last <= 10 ? few : last >= 11 ? many : n >= 100 ? hundred : word;
    return `${digits}${space}${right}`;
  });
}

/** "15 يومًا", "3 أيام", "15 days". The word comes from tx(). */
export const counted = (n: number | string, word: string): string => rightCount(`${n} ${word}`);

/** Words with commas between them; Arabic has its own comma. */
export const listed = (words: string[]): string => words.join(words.some((w) => /[\u0621-\u064A]/.test(w)) ? '، ' : ', ');
