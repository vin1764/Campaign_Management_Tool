// Turns an uploaded attendee-format .xlsx into the same SourcePack shape as public/data/source.json,
// then validates it. On any error it returns the list of problems and NO pack — never partial numbers.
//
// Parser: SheetJS Community Edition 0.20.3 installed from the vendor's CDN (cdn.sheetjs.com). The npm-registry
// "xlsx" package is frozen at 0.18.5 and carries unpatched advisories (prototype pollution, ReDoS); SheetJS
// publishes fixed releases only on its own CDN.

import * as XLSX from 'xlsx';
import type { RawTable, SourcePack } from './data';
import { FIELD_GUIDE_SHEET, README_SHEET, SHEETS, type ColType, type SheetSpec } from './schema';
import { fillMissingColumns, validateSourcePack, type Issue } from './validate';

export type { Issue } from './validate';

export type ImportResult =
  | { ok: true; pack: SourcePack; warnings: Issue[]; stats: { sheet: string; rows: number }[] }
  | { ok: false; errors: Issue[]; warnings: Issue[] };

const IST = '+05:30';
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Excel serial (days since 1899-12-30, or 1904-01-01) → wall-clock parts. Timezone-free: no Date in local time is ever created. */
function serialToWallClock(serial: number, date1904: boolean): { date: string; time: string } | null {
  if (!Number.isFinite(serial)) return null;
  const days = serial + (date1904 ? 1462 : 0);
  const ms = Math.round((days - 25569) * 86400) * 1000; // whole seconds
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  if (y < 1970 || y > 2200) return null; // a plain number in a date column, not a plausible date
  return { date: `${y}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}` };
}

const TS_TEXT = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;

function validYMD(y: number, m: number, d: number) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Normalise one cell to the representation used in source.json. Values that can't be normalised are returned
 * unchanged so the validator reports them with their row number. */
function normalise(v: unknown, type: ColType, date1904: boolean): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') { v = v.trim(); if (v === '') return null; }
  switch (type) {
    case 'datetime': {
      if (typeof v === 'number') { const p = serialToWallClock(v, date1904); return p ? `${p.date}T${p.time}${IST}` : v; }
      if (typeof v === 'string') {
        const m = TS_TEXT.exec(v); if (!m || !validYMD(+m[1], +m[2], +m[3])) return v;
        const time = `${m[4] ?? '00'}:${m[5] ?? '00'}:${m[6] ?? '00'}`;
        const off = m[7] ? (m[7] === 'Z' ? 'Z' : m[7].includes(':') ? m[7] : `${m[7].slice(0, 3)}:${m[7].slice(3)}`) : IST;
        return `${m[1]}-${m[2]}-${m[3]}T${time}${off}`;
      }
      return v;
    }
    case 'date': {
      if (typeof v === 'number') { const p = serialToWallClock(v, date1904); return p ? p.date : v; }
      if (typeof v === 'string') {
        const m = TS_TEXT.exec(v); if (!m || !validYMD(+m[1], +m[2], +m[3])) return v;
        if (!m[7] || m[7] === IST || m[7] === '+0530') return `${m[1]}-${m[2]}-${m[3]}`;
        // explicit non-IST offset: convert the instant to its IST calendar date
        const ms = Date.parse(normalise(v, 'datetime', date1904) as string);
        return Number.isFinite(ms) ? new Date(ms + 330 * 60000).toISOString().slice(0, 10) : v;
      }
      return v;
    }
    case 'number': {
      if (typeof v === 'number') return v;
      if (typeof v === 'string') { const n = Number(v.replace(/[,₹\s]/g, '')); return Number.isFinite(n) && v.replace(/[,₹\s]/g, '') !== '' ? n : v; }
      return v;
    }
    case 'boolean': {
      if (typeof v === 'boolean') return v;
      const s = String(v).toLowerCase();
      return ['true', 'yes', '1'].includes(s) ? true : ['false', 'no', '0'].includes(s) ? false : v;
    }
    case 'id':
    case 'text':
      return typeof v === 'number' || typeof v === 'boolean' ? String(v) : v;
  }
}

function findSheet(wb: XLSX.WorkBook, name: string): XLSX.WorkSheet | undefined {
  if (wb.Sheets[name]) return wb.Sheets[name];
  const k = wb.SheetNames.find(n => n.trim().toLowerCase() === name.toLowerCase());
  return k ? wb.Sheets[k] : undefined;
}

/** Sheet → grid with the spreadsheet row number of each data row (blank rows dropped). */
function grid(ws: XLSX.WorkSheet): { header: string[]; rows: unknown[][]; rowNumbers: number[] } | null {
  const ref = ws['!ref'];
  if (!ref) return null;
  const start = XLSX.utils.decode_range(ref).s.r; // 0-based index of first used row
  const all = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
  const isBlank = (r: unknown[]) => !r || r.every(v => v === null || v === undefined || (typeof v === 'string' && v.trim() === ''));
  const h = all.findIndex(r => !isBlank(r));
  if (h < 0) return null;
  const header = all[h].map(v => (v === null || v === undefined ? '' : String(v).trim()));
  while (header.length && header[header.length - 1] === '') header.pop();
  const rows: unknown[][] = [], rowNumbers: number[] = [];
  for (let i = h + 1; i < all.length; i++) {
    if (isBlank(all[i])) continue;
    rows.push(header.map((_, j) => all[i][j] ?? null));
    rowNumbers.push(start + i + 1); // 1-based spreadsheet row
  }
  return { header, rows, rowNumbers };
}

export function importAttendeeXlsx(data: ArrayBuffer | Uint8Array): ImportResult {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(data instanceof Uint8Array ? data : new Uint8Array(data), { type: 'array', cellDates: false, cellText: false, cellNF: false, cellHTML: false });
  } catch (e: any) {
    return { ok: false, errors: [{ level: 'error', sheet: '(file)', column: '(whole file)', message: `Not a readable .xlsx workbook: ${e?.message ?? e}`, fix: 'Open it in Excel and save it as "Excel Workbook (.xlsx)", then upload again.' }], warnings: [] };
  }
  const date1904 = !!wb.Workbook?.WBProps?.date1904;
  const pack: SourcePack = { event: { columns: [], rows: [] }, fieldGuide: [], readme: [] };
  const rowNumbers: Record<string, number[]> = {};
  const absentSheets: string[] = [];
  const pre: Issue[] = [];

  for (const spec of SHEETS as SheetSpec[]) {
    const ws = findSheet(wb, spec.sheet);
    const g = ws ? grid(ws) : null;
    if (!g) {
      if (spec.optionalSheet) { absentSheets.push(spec.key); pack[spec.key] = { columns: spec.columns.map(c => c.name), rows: [] }; continue; }
      if (ws) pre.push({ level: 'error', sheet: spec.sheet, column: '(header row)', message: `Required sheet "${spec.sheet}" is empty (no header row).`, fix: `Put the column names from the Field guide in the first row of "${spec.sheet}", then the data below. Tip: Download data (.xlsx) gives a file with the exact layout to copy.` });
      // a fully missing sheet is reported by the validator
      continue;
    }
    const types = new Map(spec.columns.map(c => [c.name, c.type]));
    const t: RawTable = {
      columns: g.header,
      rows: g.rows.map(r => r.map((v, j) => { const ty = types.get(g.header[j]); return ty ? normalise(v, ty, date1904) : (typeof v === 'string' ? (v.trim() || null) : v); })),
    };
    pack[spec.key] = t;
    rowNumbers[spec.key] = g.rowNumbers;
  }

  // Informational sheets (optional): Read me → list of descriptions; Field guide → rows without header.
  const rm = findSheet(wb, README_SHEET);
  if (rm) {
    const g = grid(rm);
    if (g) pack.readme = g.rows.map(r => r[r.length > 1 ? 1 : 0]).filter(v => v != null && String(v).trim() !== '').map(String);
  }
  const fg = findSheet(wb, FIELD_GUIDE_SHEET);
  if (fg) {
    const g = grid(fg);
    if (g) pack.fieldGuide = g.rows.map(r => r.slice(0, 4).map(v => (v == null ? null : String(v))));
  }

  const { errors, warnings } = validateSourcePack(pack, { rowNumbers, absentSheets });
  if (!rm) warnings.push({ level: 'warning', sheet: README_SHEET, column: '(whole sheet)', message: `Sheet "${README_SHEET}" not found (informational only).`, fix: 'Nothing to do; the sheet only documents the data.' });
  if (!fg) warnings.push({ level: 'warning', sheet: FIELD_GUIDE_SHEET, column: '(whole sheet)', message: `Sheet "${FIELD_GUIDE_SHEET}" not found (informational only).`, fix: 'Nothing to do; the column rules are built into the app.' });
  const allErrors = [...pre, ...errors.filter(e => !pre.some(p => p.sheet === e.sheet && /missing\.$/.test(e.message)))];
  if (allErrors.length) return { ok: false, errors: allErrors, warnings };
  const filled = fillMissingColumns(pack);
  return { ok: true, pack: filled, warnings, stats: SHEETS.map(s => ({ sheet: s.sheet, rows: (filled[s.key] as RawTable).rows.length })) };
}
