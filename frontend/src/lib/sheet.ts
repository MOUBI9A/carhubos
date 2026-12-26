/**
 * Reads the first sheet of an Excel file, a CSV file, or cells pasted from Excel, as rows of text.
 * An .xlsx file is a zip with two small XML files that matter here, so no library is needed.
 */
export class SheetError extends Error {}

const MAX_BYTES = 10 * 1024 * 1024;
/** Years of old contracts fit; a file with more lines is cut in two by the person, never by us in silence. */
const MAX_ROWS = 20_000;

function tidy(rows: string[][]): string[][] {
  const full = rows.map((r) => r.map((c) => c.replace(/\s+/g, ' ').trim())).filter((r) => r.some(Boolean));
  if (full.length > MAX_ROWS) throw new SheetError('too many lines');
  return full;
}

/** "a;b" , "a,b" or tabs: the sign that is used most in the first line wins. */
export function readCsv(text: string): string[][] {
  const clean = text.replace(/^\ufeff/, '');
  const first = clean.slice(0, clean.search(/\r?\n|$/));
  const mark = ['\t', ';', ',', '|'].reduce((a, m) => (first.split(m).length > first.split(a).length ? m : a), '\t');
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === mark || c === '\n') {
      rows[rows.length - 1].push(cell);
      cell = '';
      if (c === '\n') rows.push([]);
    } else if (c !== '\r') cell += c;
  }
  rows[rows.length - 1].push(cell);
  return tidy(rows);
}

async function unzip(bytes: Uint8Array, wanted: (name: string) => boolean): Promise<Map<string, string>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The list of files is at the end of a zip.
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new SheetError('not a zip');
  const files = new Map<string, string>();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const start = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (wanted(name)) {
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
      const packed = bytes.slice(from, from + size);
      files.set(name, method === 0 ? new TextDecoder().decode(packed) : await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
const all = (node: Document | Element, tag: string) => [...node.getElementsByTagNameNS('*', tag)];
const letters = (ref: string) => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const files = await unzip(bytes, (n) => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/[^/]+\.xml$/.test(n));
  // The first tab of the workbook is not always called sheet1.xml.
  const rel = files.get('xl/_rels/workbook.xml.rels');
  const book = files.get('xl/workbook.xml');
  const id = book && all(parse(book), 'sheet')[0]?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const target = rel && id ? all(parse(rel), 'Relationship').find((r) => r.getAttribute('Id') === id)?.getAttribute('Target') : null;
  const path = target ? `xl/${target.replace(/^\/?(xl\/)?/, '')}` : 'xl/worksheets/sheet1.xml';
  const sheet = files.get(path) ?? [...files].find(([n]) => n.startsWith('xl/worksheets/'))?.[1];
  if (!sheet) throw new SheetError('no sheet');
  const shared = all(parse(files.get('xl/sharedStrings.xml') ?? '<sst/>'), 'si').map((si) => all(si, 't').filter((t) => t.parentElement?.localName !== 'rPh').map((t) => t.textContent ?? '').join(''));
  return tidy(
    all(parse(sheet), 'row').map((row) => {
      const cells: string[] = [];
      for (const c of all(row, 'c')) {
        const type = c.getAttribute('t');
        const value = all(c, 'v')[0]?.textContent ?? '';
        const text = type === 's' ? (shared[Number(value)] ?? '') : type === 'inlineStr' ? all(c, 't').map((t) => t.textContent ?? '').join('') : type === 'e' ? '' : value;
        const ref = c.getAttribute('r');
        cells[ref ? letters(ref) : cells.length] = text;
      }
      return Array.from(cells, (c) => c ?? '');
    }),
  );
}

export async function readSheet(file: File): Promise<string[][]> {
  if (file.size > MAX_BYTES) throw new SheetError('too big');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  // The old .xls format (before 2007) is something else.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new SheetError('old excel');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Excel in French saves CSV files this way.
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return readCsv(text);
}
