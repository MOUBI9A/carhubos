import ar from '../../messages/ar.json';
import en from '../../messages/en.json';
import fr from '../../messages/fr.json';
import arRaw from '../../messages/ar.json?raw';
import enRaw from '../../messages/en.json?raw';
import frRaw from '../../messages/fr.json?raw';
import { defaultLocale, dirForLocale, locales } from './config';
import { describe, expect, it } from 'vitest';

function flatten(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return prefix ? [prefix] : [];
  return Object.entries(value).flatMap(([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key));
}

type ObjectFrame = {
  kind: 'object';
  path: string;
  keys: Set<string>;
  expectingKey: boolean;
  currentKey?: string;
};
type ArrayFrame = { kind: 'array'; path: string; index: number };
type Frame = ObjectFrame | ArrayFrame;

/**
 * Scan raw JSON text for duplicate keys within any single object.
 *
 * Parsed imports cannot see duplicates (the parser keeps the last value),
 * so this runs on the raw source text. Strings are tokenised respecting
 * escapes and decoded with JSON.parse, so `"a"` and `"\u0061"` count as
 * the same key while braces/quotes inside string values never affect
 * nesting. Returns JSON paths (e.g. `$.a.b`) of duplicate keys.
 */
function findDuplicateKeys(raw: string): string[] {
  const duplicates: string[] = [];
  const stack: Frame[] = [];

  const childPath = (): string => {
    const parent = stack[stack.length - 1];
    if (!parent) return '$';
    return parent.kind === 'object'
      ? `${parent.path}.${parent.currentKey ?? ''}`
      : `${parent.path}[${parent.index}]`;
  };

  const completeValue = () => {
    const parent = stack[stack.length - 1];
    if (!parent) return;
    if (parent.kind === 'object') {
      parent.expectingKey = true;
      parent.currentKey = undefined;
    } else {
      parent.index += 1;
    }
  };

  let i = 0;
  while (i < raw.length) {
    const char = raw[i];
    if (char === ' ' || char === '\n' || char === '\r' || char === '\t') {
      i += 1;
      continue;
    }
    if (char === '{' || char === '[') {
      stack.push(
        char === '{'
          ? { kind: 'object', path: childPath(), keys: new Set<string>(), expectingKey: true }
          : { kind: 'array', path: childPath(), index: 0 },
      );
      i += 1;
      continue;
    }
    if (char === '}' || char === ']') {
      stack.pop();
      completeValue();
      i += 1;
      continue;
    }
    if (char === ',' || char === ':') {
      i += 1;
      continue;
    }
    if (char === '"') {
      let j = i + 1;
      while (j < raw.length) {
        if (raw[j] === '\\') {
          j += 2;
          continue;
        }
        if (raw[j] === '"') break;
        j += 1;
      }
      const decoded = JSON.parse(raw.slice(i, j + 1)) as string;
      const top = stack[stack.length - 1];
      if (top?.kind === 'object' && top.expectingKey) {
        if (top.keys.has(decoded)) {
          duplicates.push(`${top.path}.${decoded}`);
        } else {
          top.keys.add(decoded);
        }
        top.currentKey = decoded;
        top.expectingKey = false;
      } else {
        completeValue();
      }
      i = j + 1;
      continue;
    }
    // Number / true / false / null: consume up to the next delimiter.
    let j = i;
    while (j < raw.length && !',}] \n\r\t'.includes(raw[j])) j += 1;
    completeValue();
    i = j;
  }
  return duplicates;
}

describe('locale catalogs', () => {
  it('keeps the three catalogs structurally identical', () => {
    const expected = flatten(fr).sort();
    expect(flatten(ar).sort()).toEqual(expected);
    expect(flatten(en).sort()).toEqual(expected);
  });

  it('does not contain empty translations', () => {
    for (const catalog of [fr, ar, en]) {
      expect(flatten(catalog).every((key) => {
        const value = key.split('.').reduce<unknown>((current, segment) => (
          current && typeof current === 'object' ? (current as Record<string, unknown>)[segment] : undefined
        ), catalog);
        return typeof value === 'string' ? value.trim().length > 0 : true;
      })).toBe(true);
    }
  });


  it('has no duplicate keys in the raw catalog sources', () => {
    // Vite ?raw imports give the exact source text; parsed JSON imports
    // above cannot detect duplicate keys (last value wins at parse time).
    const rawCatalogs: Record<string, string> = { fr: frRaw, ar: arRaw, en: enRaw };
    for (const locale of locales) {
      const raw = rawCatalogs[locale];
      expect(typeof raw, `${locale}.json ?raw import`).toBe('string');
      expect(raw.length, `${locale}.json ?raw import`).toBeGreaterThan(0);
      expect(findDuplicateKeys(raw), `${locale}.json raw source`).toEqual([]);
    }
  });

  it('keeps the locale contract explicit', () => {
    expect(locales).toEqual(['fr', 'ar', 'en']);
    expect(defaultLocale).toBe('fr');
    expect(dirForLocale('ar')).toBe('rtl');
    expect(dirForLocale('fr')).toBe('ltr');
    expect(dirForLocale('en')).toBe('ltr');
  });
});

describe('raw duplicate-key scanner', () => {
  it('detects duplicates that parsed JSON would collapse', () => {
    expect(findDuplicateKeys('{"a":1,"a":2}')).toEqual(['$.a']);
    expect(findDuplicateKeys('{"a":{"b":1,"b":2}}')).toEqual(['$.a.b']);
    expect(findDuplicateKeys('{"a":1,"\\u0061":2}')).toEqual(['$.a']);
  });

  it('allows the same key in sibling objects', () => {
    expect(findDuplicateKeys('{"a":{"x":1},"b":{"x":2}}')).toEqual([]);
    expect(findDuplicateKeys('[{"x":1},{"x":2}]')).toEqual([]);
  });

  it('ignores braces inside string values', () => {
    expect(findDuplicateKeys('{"a":"}{[","b":1}')).toEqual([]);
    expect(findDuplicateKeys('{"a":"}{[","a":1}')).toEqual(['$.a']);
  });
});
