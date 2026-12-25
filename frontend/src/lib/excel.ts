/**
 * Writes a real Excel file (.xlsx). A CSV opens as one single column in a French Excel, because
 * it expects ";" there and "," elsewhere. An .xlsx is a zip with six small text files, so no
 * library is needed. Reading them is the job of ./sheet.ts.
 */
export type ExcelCell = string | number | Date | null | undefined;
export interface ExcelOptions {
  /** The name of the tab. */
  sheet?: string;
  /** Rows at the end that are a total: written in bold. */
  totals?: number;
  rtl?: boolean;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org';
// eslint-disable-next-line no-control-regex -- these signs are not allowed in XML
const safe = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
/** Excel counts days from 30 December 1899. */
const dayNumber = (d: Date) => Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86_400_000) + 25569;

// The numbers of the looks below: 0 text, 1 title, 2 number, 3 day, 4 total text, 5 total number.
const LOOKS = `<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDE7FB"/></patternFill></fill></fills><borders count="2"><border/><border><top style="thin"><color rgb="FF6D3FD1"/></top></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="1" borderId="1" applyFont="1" applyBorder="1"/><xf numFmtId="4" fontId="1" borderId="1" applyFont="1" applyBorder="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function sheetXml(rows: ExcelCell[][], { totals = 0, rtl = false }: ExcelOptions = {}): string {
  const columns = Math.max(1, ...rows.map((r) => r.length));
  const width = (c: number) => Math.min(48, Math.max(9, ...rows.map((r) => (r[c] instanceof Date ? 11 : String(r[c] ?? '').length + 2))));
  // One price with cents: then the whole column shows cents.
  const cents = Array.from({ length: columns }, (_, c) => rows.some((r) => typeof r[c] === 'number' && !Number.isInteger(r[c])));
  const cell = (value: ExcelCell, r: number, c: number) => {
    const at = `${letter(c)}${r + 1}`;
    const total = r > 0 && r >= rows.length - totals;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : `<c r="${at}" s="3"><v>${dayNumber(value)}</v></c>`;
    if (typeof value === 'number') return Number.isFinite(value) ? `<c r="${at}" s="${cents[c] ? (total ? 5 : 2) : total ? 4 : 0}"><v>${value}</v></c>` : '';
    if (value === null || value === undefined || value === '') return total ? `<c r="${at}" s="4"/>` : '';
    return `<c r="${at}" t="inlineStr" s="${r === 0 ? 1 : total ? 4 : 0}"><is><t xml:space="preserve">${safe(value)}</t></is></c>`;
  };
  return `${HEAD}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${Array.from({ length: columns }, (_, c) => `<col min="${c + 1}" max="${c + 1}" width="${width(c)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join('')}</row>`).join('')}</sheetData></worksheet>`;
}

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** A zip without compression: the files are small. */
function zip(files: [string, string][]): Uint8Array<ArrayBuffer> {
  const text = new TextEncoder();
  const parts: Uint8Array[] = [];
  const list: Uint8Array[] = [];
  let at = 0;
  for (const [name, content] of files) {
    const n = text.encode(name);
    const body = text.encode(content);
    const facts = (size: number, sign: number, shift: number) => {
      const b = new Uint8Array(size + n.length);
      const v = new DataView(b.buffer);
      v.setUint32(0, sign, true);
      v.setUint16(4, 20, true);
      if (shift) v.setUint16(6, 20, true);
      v.setUint16(6 + shift, 0x0800, true); // names are UTF-8
      v.setUint16(12 + shift, 0x21, true); // 1 January 1980
      v.setUint32(14 + shift, crc32(body), true);
      v.setUint32(18 + shift, body.length, true);
      v.setUint32(22 + shift, body.length, true);
      v.setUint16(26 + shift, n.length, true);
      b.set(n, size);
      return { b, v };
    };
    parts.push(facts(30, 0x04034b50, 0).b, body);
    const entry = facts(46, 0x02014b50, 2);
    entry.v.setUint32(42, at, true);
    list.push(entry.b);
    at += 30 + n.length + body.length;
  }
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, list.reduce((s, x) => s + x.length, 0), true);
  v.setUint32(16, at, true);
  const every = [...parts, ...list, end];
  const out = new Uint8Array(every.reduce((s, x) => s + x.length, 0));
  every.reduce((pos, x) => (out.set(x, pos), pos + x.length), 0);
  return out;
}

export function excelFile(rows: ExcelCell[][], options: ExcelOptions = {}): Uint8Array<ArrayBuffer> {
  const tab = safe((options.sheet || 'CarHub').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${HEAD}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="${tab}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', HEAD + LOOKS],
    ['xl/worksheets/sheet1.xml', sheetXml(rows, options)],
  ]);
}

export function downloadExcel(name: string, rows: ExcelCell[][], options?: ExcelOptions): void {
  const url = URL.createObjectURL(new Blob([excelFile(rows, options)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}
