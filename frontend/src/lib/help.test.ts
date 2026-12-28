import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isOurText } from '@/i18n/tx';
import { HELP, parts } from './help';

describe('help', () => {
  it('names only buttons that exist, the same ones in every language', () => {
    for (const item of HELP)
      for (const words of [item.q, ...item.steps]) {
        const names = words.map((w) => parts(w).flatMap((p) => (typeof p === 'string' ? [] : [p.button])).sort().join('|'));
        expect(new Set(names).size, words[0]).toBe(1);
        for (const b of names[0].split('|').filter(Boolean)) expect(isOurText(b), `${item.id}: ${b}`).toBe(true);
      }
  });
  it('has each question one time', () => {
    expect(new Set(HELP.map((h) => h.id)).size).toBe(HELP.length);
  });
  it('names only buttons that are on a screen today', () => {
    const src = join(process.cwd(), 'src');
    const code = (readdirSync(src, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.|help\.ts$|dictionary\.ts$/.test(f))
      .map((f) => readFileSync(join(src, f), 'utf8'))
      .join('\n');
    const names = new Set(HELP.flatMap((h) => h.steps.flatMap((s) => parts(s[0]).flatMap((p) => (typeof p === 'string' ? [] : [p.button])))));
    expect([...names].filter((n) => !code.includes(n))).toEqual([]);
  });
});
