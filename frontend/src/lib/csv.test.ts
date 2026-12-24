import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';

describe('csv', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(toCsv([['a,b', 'say "hi"'], [1, null]])).toBe('"a,b","say ""hi"""\r\n1,');
  });
  it('stops text from running as a spreadsheet formula but keeps phone numbers', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+212600000100')).toBe('+212600000100');
    expect(csvCell(-12.5)).toBe('-12.5');
  });
});
