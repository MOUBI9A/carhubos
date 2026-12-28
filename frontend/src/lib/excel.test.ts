import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { excelFile } from './excel';
import { readXlsx } from './sheet';

describe('excel', () => {
  const rows = [
    ['Jour', 'Client', 'Montant'],
    [new Date('2026-12-25T23:30:00Z'), 'Hélène & "Omar" <b>', 1234.5],
    [new Date('2026-12-01T00:00:00Z'), 'سلمى\u0007', 300],
    [null, '=1+1', undefined],
    ['Total', '', 1534.5],
  ];
  it('is a file that our own reader opens, with accents, Arabic and signs', async () => {
    const file = excelFile(rows, { sheet: 'Décembre: 2026/12', totals: 1, rtl: true });
    if (process.env.EXCEL_OUT) writeFileSync(process.env.EXCEL_OUT, file);
    expect(await readXlsx(file)).toEqual([
      ['Jour', 'Client', 'Montant'],
      ['46381', 'Hélène & "Omar" <b>', '1234.5'],
      ['46357', 'سلمى', '300'],
      ['', '=1+1'],
      ['Total', '', '1534.5'],
    ]);
  });
});
