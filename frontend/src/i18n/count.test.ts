import { describe, expect, it } from 'vitest';
import { fill } from '@/lib/site';
import { counted, rightCount, listed } from './count';

describe('rightCount', () => {
  it.each([
    ['3 أيام', '3 أيام'],
    ['15 أيام', '15 يومًا'],
    ['10 يومًا', '10 أيام'],
    ['100 أيام', '100 يوم'],
    ['103 يوم', '103 أيام'],
    ['1,250 سيارات', '1,250 سيارة'],
    ['30 سيارات متاحة في الرباط', '30 سيارة متاحة في الرباط'],
    ['بلا كراء منذ 5 يومًا', 'بلا كراء منذ 5 أيام'],
    ['12 عمليات كراء إضافية', '12 عملية كراء إضافية'],
  ])('%s → %s', (text, right) => expect(rightCount(text)).toBe(right));

  it.each(['15 days', '15 jours', '2 أيام', '1 يوم', '2.5 أيام', '12 أيامك', 'أيام 12'])('leaves %s alone', (text) => expect(rightCount(text)).toBe(text));

  it('works by itself in every text with a number', () => {
    expect(fill('لمدة {n} أيام', { n: 14 })).toBe('لمدة 14 يومًا');
    expect(fill('for {n} days', { n: 14 })).toBe('for 14 days');
    expect(counted(21, 'أيام')).toBe('21 يومًا');
  });
});

describe('a name written by a person', () => {
  it('is never changed', () => expect(fill('{name}: {n} أيام', { name: 'وكالة 15 أيام', n: 20 })).toBe('وكالة 15 أيام: 20 يومًا'));

  it('cannot keep the server busy', () => {
    const start = performance.now();
    rightCount(`وكالة ${'1'.repeat(100_000)}`);
    rightCount(`وكالة ${'1 '.repeat(50_000)}`);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('listed', () => {
  it('uses the comma of the language', () => {
    expect(listed(['Carte', 'Permis'])).toBe('Carte, Permis');
    expect(listed(['البطاقة', 'الرخصة'])).toBe('البطاقة، الرخصة');
  });
});
