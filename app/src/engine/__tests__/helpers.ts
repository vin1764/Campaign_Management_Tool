import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import type { RawTable, SourcePack } from '../data';
import { FIELD_GUIDE_SHEET, README_SHEET, SHEETS } from '../schema';
import { importAttendeeXlsx } from '../importXlsx';

export const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url);
export const repoFile = (rel: string) => new URL(`../../../../${rel}`, import.meta.url);

export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

let generatedPack: SourcePack | null = null;
/** The generated 2026 dataset (imported once per test file). */
export function generated(): SourcePack {
  if (!generatedPack) {
    const r = importAttendeeXlsx(readFileSync(fixture('generated-2026.xlsx')));
    if (!r.ok) throw new Error('generated fixture failed to import: ' + JSON.stringify(r.errors));
    generatedPack = r.pack;
  }
  return clone(generatedPack);
}

/** Write a pack back to an .xlsx in memory (dates as ISO text — also exercises the importer's text-date path). */
export function packToXlsx(pack: SourcePack, opts: { omit?: string[]; headerOnly?: string[]; extraSheets?: Record<string, unknown[][]> } = {}): Uint8Array {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['topic', 'description'], ...pack.readme.map((d, i) => [`t${i}`, d])]), README_SHEET);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['source_table', 'field', 'data_type', 'meaning'], ...pack.fieldGuide]), FIELD_GUIDE_SHEET);
  for (const s of SHEETS) {
    if (opts.omit?.includes(s.sheet)) continue;
    const t = pack[s.key] as RawTable;
    const aoa = opts.headerOnly?.includes(s.sheet) ? [t.columns] : [t.columns, ...t.rows];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), s.sheet);
  }
  for (const [name, aoa] of Object.entries(opts.extraSheets ?? {})) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
}

/** Set a cell by column name on the given row index of a pack table. */
export function setCell(pack: SourcePack, key: string, rowIdx: number, col: string, value: unknown) {
  const t = pack[key] as RawTable; const j = t.columns.indexOf(col);
  if (j < 0) throw new Error(`no column ${col} in ${key}`);
  t.rows[rowIdx][j] = value;
}

/** Collect every human-readable string the engine produces, for "no hard-coded data" scans. */
export function allText(x: unknown): string {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(x);
  return out.join('\n');
}
