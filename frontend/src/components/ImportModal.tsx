"use client";

import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { buildRows, dayText, FIELDS, guessColumns, hasHeader, type Kind } from '@/lib/import-rows';
import { readCsv, readSheet, SheetError } from '@/lib/sheet';
import { fill } from '@/lib/site';
import { cn } from '@/lib/utils';

const PART: Record<Kind, number> = { customers: 200, cars: 100, rentals: 200 };
const DOOR: Record<Kind, string> = { customers: '/customers/import', cars: '/cars/import', rentals: '/old-rentals/import' };
const WORDS: Record<Kind, { title: string; text: string; ready: string; choose: string; add: string; file: string }> = {
  customers: { title: 'Clients from Excel', text: 'Add all your clients at once.', ready: '{n} clients are ready', choose: 'Choose the columns of the name and the phone.', add: 'Add {n} clients', file: 'clients' },
  cars: { title: 'Cars from Excel', text: 'Add all your cars at once.', ready: '{n} cars are ready', choose: 'Choose the columns of the brand, the license plate and the price.', add: 'Add {n} cars', file: 'voitures' },
  rentals: { title: 'Old rentals from Excel', text: 'One line for each old contract. New clients are added too.', ready: '{n} old rentals are ready', choose: 'Choose the columns of the name, the phone or ID number, the car and the day it left.', add: 'Add all {n}', file: 'anciennes-locations' },
};
const EXAMPLE: Record<Kind, string[][]> = {
  customers: [['Prénom', 'Nom de famille', 'Téléphone', 'Email', 'CIN'], ['Sara', 'Amrani', '0612345678', 'sara@example.com', 'BE778812'], ['Omar', 'Tazi', '0661223344', '', '']],
  cars: [['Marque', 'Modèle', 'Matricule', 'Prix par jour', 'Année', 'Kilométrage', 'Carburant', 'Boîte'], ['Dacia', 'Logan', '12345-A-6', '280', '2024', '45200', 'Diesel', 'Manuelle'], ['Renault', 'Clio 5', '67890-B-6', '350', '2023', '31000', 'Essence', 'Automatique']],
  rentals: [['Client', 'Téléphone', 'CIN', 'Voiture', 'Matricule', 'Date de départ', 'Date de retour', 'Montant', 'N° contrat'], ['Sara Amrani', '0612345678', 'BE778812', 'Dacia Logan', '12345-A-6', '05/07/2022', '12/07/2022', '1960', '2022-118'], ['Omar Tazi', '0661223344', '', 'Renault Clio', '67890-B-6', '14/08/2023', '17/08/2023', '1050', '2023-204']],
};

/** Excel keeps a day as a number such as 44747: nobody can check that, so it is shown as a day. */
const sample = (key: string, text = '') => (((key === 'from' || key === 'to') && dayText(text).split('-').reverse().join('/')) || text || '…');

/** Clients, cars or old rentals from an Excel file: choose it, look at the result, add. Nothing is saved before the last press. */
export function ImportModal({ kind, isOpen, onClose, onDone }: { kind: Kind; isOpen: boolean; onClose: () => void; onDone: () => void }) {
  const tx = useTx();
  const file = useRef<HTMLInputElement>(null);
  const [table, setTable] = useState<string[][] | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [header, setHeader] = useState(true);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ added: number; known: number; clients: number; stopped?: string } | null>(null);
  const words = WORDS[kind];

  const rows = useMemo(() => (table ? buildRows(kind, table, columns, header) : []), [table, columns, header, kind]);
  const good = rows.filter((r) => !r.problem);
  const bad = rows.filter((r) => r.problem);

  const close = () => {
    if (progress !== null) return;
    onClose();
    setTable(null);
    setResult(null);
    setProblem('');
  };

  const take = (data: string[][]) => {
    if (!data.length) return setProblem(tx('This file is empty.'));
    const width = Math.max(...data.map((r) => r.length));
    const even = data.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
    const top = hasHeader(kind, even);
    setProblem('');
    setHeader(top);
    setColumns(top ? guessColumns(kind, even[0]) : even[0].map(() => ''));
    setTable(even);
  };

  const open = async (chosen?: File | string) => {
    if (!chosen) return;
    setReading(true);
    setProblem('');
    try {
      take(typeof chosen === 'string' ? readCsv(chosen) : await readSheet(chosen));
    } catch (err) {
      const why = err instanceof SheetError ? err.message : '';
      setProblem(tx(why === 'old excel' ? 'This is an old Excel file (.xls). In Excel press “Save as” and choose .xlsx.' : why === 'too big' ? 'This file is too big.' : why === 'too many lines' ? 'This file has more than 20,000 lines. Cut it into two files.' : 'This file cannot be opened. Use an Excel (.xlsx) or CSV file.'));
    } finally {
      setReading(false);
      if (file.current) file.current.value = '';
    }
  };

  const example = () => {
    const url = URL.createObjectURL(new Blob([`\ufeff${EXAMPLE[kind].map((r) => r.join(';')).join('\r\n')}`], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `carhub-${words.file}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const add = async () => {
    const total = { added: 0, known: 0, clients: 0 } as { added: number; known: number; clients: number; stopped?: string };
    setProgress(0);
    setProblem('');
    try {
      for (let i = 0; i < good.length && !total.stopped; i += PART[kind]) {
        const { data } = await api.post(DOOR[kind], { rows: good.slice(i, i + PART[kind]).map((r) => r.data) });
        total.added += data.added;
        total.known += data.known;
        total.clients += data.clients ?? 0;
        total.stopped = data.stopped;
        setProgress(Math.min(good.length, i + PART[kind]));
      }
      setResult(total);
      onDone();
    } catch (err) {
      const text = String((err as { response?: { data?: { message?: unknown } } }).response?.data?.message ?? '');
      if (total.added) onDone();
      setProblem(tx(/plan|limit/i.test(text) ? 'Your plan has reached its limit. Look at “Plan and billing”.' : 'Not everything was added. Check your internet and press again: nothing is added two times.'));
    } finally {
      setProgress(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={close} title={tx(words.title)} description={tx(words.text)} size="xl">
      {result ? (
        <div className="py-6 text-center" role="status">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
          <p className="mt-4 text-2xl font-semibold tracking-tight text-foreground">{fill(tx('{n} added'), { n: result.added })}</p>
          {result.clients > 0 && <p className="mt-1 text-text-muted">{fill(tx('{n} new clients in your list.'), { n: result.clients })}</p>}
          {result.known > 0 && <p className="mt-1 text-text-muted">{fill(tx('{n} were already in your list.'), { n: result.known })}</p>}
          {result.stopped && <p className="mx-auto mt-3 max-w-md rounded-xl bg-warning/10 px-4 py-3 text-sm">{tx('Your plan has reached its limit. Look at “Plan and billing”.')}</p>}
          <Button size="lg" className="mt-7 min-w-40" onClick={close}>{tx('Close')}</Button>
        </div>
      ) : !table ? (
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => file.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              open(e.dataTransfer.files[0]);
            }}
            className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border px-6 py-10 text-center transition-colors hover:border-primary"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><FileSpreadsheet className="h-7 w-7" /></span>
            <span className="mt-2 text-lg font-semibold text-foreground">{reading ? tx('Reading the file…') : tx('Choose your Excel file')}</span>
            <span className="text-sm text-text-muted">{tx('.xlsx or .csv. Any order of columns is fine.')}</span>
          </button>
          <input ref={file} type="file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => open(e.target.files?.[0])} />
          <label className="block text-sm font-medium text-foreground">
            {tx('Or copy the cells in Excel or Google Sheets, and paste them here')}
            <textarea rows={3} onPaste={(e) => {
              const text = e.clipboardData.getData('text/plain');
              if (!text.trim()) return;
              e.preventDefault();
              void open(text);
            }} placeholder={tx('Press here, then paste')} className="mt-1.5 w-full resize-none rounded-xl border border-border bg-surface px-4 py-3 text-foreground outline-none placeholder:text-text-faint focus:border-primary" />
          </label>
          {problem && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{problem}</p>}
          <button type="button" onClick={example} className="h-10 text-sm font-semibold text-primary hover:underline">{tx('Download an example file')}</button>
        </div>
      ) : (
        <div className="space-y-6">
          <section>
            <h3 className="font-semibold text-foreground">{tx('What is in each column?')}</h3>
            <p className="mt-0.5 text-sm text-text-muted">{tx('CarHub guessed. Change what is wrong.')}</p>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {columns.map((key, i) => (
                <label key={i} className={cn('block min-w-0 rounded-xl border p-3 text-sm', key ? 'border-primary/40 bg-primary/5' : 'border-hairline')}>
                  <span dir="auto" className="block truncate font-medium text-foreground">{(header && table[0][i]) || `${tx('Column')} ${i + 1}`}</span>
                  <span dir="auto" className="block truncate text-text-muted">{sample(key, table.slice(header ? 1 : 0).find((r) => r[i])?.[i])}</span>
                  <select value={key} onChange={(e) => setColumns(columns.map((c, n) => (n === i ? e.target.value : c === e.target.value ? '' : c)))} className="mt-2 h-10 w-full rounded-lg border border-border bg-surface px-2 text-foreground outline-none focus:border-primary">
                    <option value="">{tx('Do not use')}</option>
                    {FIELDS[kind].map((f) => <option key={f.key} value={f.key}>{tx(f.label)}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <label className="mt-3 flex min-h-10 w-fit cursor-pointer items-center gap-2.5 text-sm text-foreground">
              <input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} className="h-5 w-5 accent-primary" />{tx('The first line holds the names of the columns')}
            </label>
          </section>

          <section>
            <h3 className="font-semibold text-foreground">{fill(tx(words.ready), { n: good.length })}</h3>
            <ul className="mt-2 max-h-52 divide-y divide-hairline overflow-y-auto rounded-xl border border-hairline">
              {good.slice(0, 50).map((r) => <li key={r.line} className="flex justify-between gap-4 px-4 py-2.5 text-sm"><span dir="auto" className="truncate font-medium text-foreground">{r.title}</span><span className="shrink-0 text-text-muted" dir="ltr">{r.detail}</span></li>)}
              {good.length > 50 && <li className="px-4 py-2.5 text-sm text-text-muted">{fill(tx('… and {n} more'), { n: good.length - 50 })}</li>}
              {!good.length && <li className="px-4 py-6 text-center text-sm text-text-muted">{tx(words.choose)}</li>}
            </ul>
            {bad.length > 0 && good.length > 0 && (
              <details className="mt-3 rounded-xl bg-warning/10 px-4 py-3 text-sm">
                <summary className="flex cursor-pointer items-center gap-2 font-medium text-foreground"><AlertTriangle className="h-4 w-4 text-warning" />{fill(tx(bad.length === 1 ? '1 line is not added' : '{n} lines are not added'), { n: bad.length })}</summary>
                <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-text-muted">{bad.slice(0, 100).map((r) => <li key={r.line}>{fill(tx('Line {n}'), { n: r.line })}{r.title && `, ${r.title}`}: {tx(r.problem!)}</li>)}</ul>
              </details>
            )}
          </section>

          {problem && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{problem}</p>}
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <Button type="button" variant="outline" size="lg" disabled={progress !== null} onClick={() => setTable(null)}>{tx('Another file')}</Button>
            <Button type="button" size="lg" disabled={!good.length} isLoading={progress !== null} onClick={add}><Upload className="h-5 w-5" />{progress !== null ? `${progress} / ${good.length}` : fill(tx(words.add), { n: good.length })}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
