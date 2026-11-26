// Validates a SourcePack against the attendee-format contract in ./schema.
// Errors block the dataset entirely (no partial numbers are ever computed from an invalid pack);
// warnings are shown to the user but the dataset is usable.

import { ts, type RawTable, type SourcePack } from './data';
import { SHEETS, SUPPORTED_CURRENCY, SUPPORTED_TIMEZONE, type SheetSpec } from './schema';

export interface Issue {
  level: 'error' | 'warning';
  sheet: string;
  column?: string;
  /** spreadsheet row numbers (header = row 1), first few only */
  rows?: number[];
  /** total rows affected */
  count?: number;
  message: string;
  /** what to do about it, in plain words */
  fix?: string;
}

export interface ValidationContext {
  /** original spreadsheet row number for each data row, per table key (from the importer) */
  rowNumbers?: Record<string, number[]>;
  /** table keys whose sheet was absent from the file (optional sheets only) */
  absentSheets?: string[];
}

const MAX_ROWS_LISTED = 10;
const isEmpty = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TS = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;

/** Strict: ISO-8601 shape, a real calendar date and time (JS Date.parse silently rolls 2026-02-30 into March). */
export function isValidTimestamp(v: unknown): boolean {
  const m = ISO_TS.exec(String(v).trim());
  if (!m) return false;
  const [y, mo, d, h = '0', mi = '0', se = '0'] = m.slice(1, 7).map(x => x ?? undefined) as string[];
  const dt = new Date(Date.UTC(+y, +mo - 1, +d));
  if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== +mo - 1 || dt.getUTCDate() !== +d) return false;
  if (+h > 23 || +mi > 59 || +se > 59) return false;
  return Number.isFinite(ts(v));
}

export function validateSourcePack(pack: SourcePack, ctx: ValidationContext = {}): { errors: Issue[]; warnings: Issue[] } {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const tables: Record<string, { spec: SheetSpec; t: RawTable }> = {};

  for (const spec of SHEETS) {
    const t = pack[spec.key] as RawTable | undefined;
    if (!t || !Array.isArray(t.columns) || !Array.isArray(t.rows)) {
      if (spec.optionalSheet) { warnings.push({ level: 'warning', sheet: spec.sheet, column: '(whole sheet)', message: `Optional sheet "${spec.sheet}" is missing; it is treated as empty.`, fix: `Add a sheet named "${spec.sheet}" if you have this data; otherwise nothing to do.` }); continue; }
      errors.push({ level: 'error', sheet: spec.sheet, column: '(whole sheet)', message: `Required sheet "${spec.sheet}" is missing.`, fix: `Add a sheet named exactly "${spec.sheet}" with the header row listed in the Field guide. Tip: Download data (.xlsx) gives a file with the exact layout to copy.` });
      continue;
    }
    if (ctx.absentSheets?.includes(spec.key)) warnings.push({ level: 'warning', sheet: spec.sheet, column: '(whole sheet)', message: `Optional sheet "${spec.sheet}" is missing; it is treated as empty.`, fix: `Add a sheet named "${spec.sheet}" if you have this data; otherwise nothing to do.` });
    tables[spec.key] = { spec, t };
    const rowNo = (i: number) => ctx.rowNumbers?.[spec.key]?.[i] ?? i + 2;
    const colIdx = new Map(t.columns.map((c, i) => [String(c), i]));

    // ---- columns
    const dupCols = t.columns.filter((c, i) => t.columns.indexOf(c) !== i);
    for (const d of new Set(dupCols)) errors.push({ level: 'error', sheet: spec.sheet, column: String(d), message: `Column "${d}" appears more than once in sheet "${spec.sheet}".`, fix: `Delete or rename one of the "${d}" columns (header row).` });
    for (const col of spec.columns) {
      if (colIdx.has(col.name)) continue;
      if (col.required) errors.push({ level: 'error', sheet: spec.sheet, column: col.name, message: `Required column "${col.name}" is missing from sheet "${spec.sheet}".`, fix: `Add a column headed exactly "${col.name}" in the header row (first row) of "${spec.sheet}". Tip: Download data (.xlsx) gives a file with the exact layout to copy.` });
      else warnings.push({ level: 'warning', sheet: spec.sheet, column: col.name, message: `Optional column "${col.name}" is missing from sheet "${spec.sheet}"; left empty.`, fix: `Add a "${col.name}" column if you have the data; otherwise nothing to do.` });
    }

    // ---- row counts
    if (spec.key === 'event' && t.rows.length !== 1) errors.push({ level: 'error', sheet: spec.sheet, column: '(all rows)', message: `Sheet "${spec.sheet}" must have exactly one data row (found ${t.rows.length}).`, fix: 'Keep the header row and exactly one row describing the event; delete the others.' });
    if (spec.key === 'campaigns' && t.rows.length === 0) errors.push({ level: 'error', sheet: spec.sheet, column: '(all rows)', message: `Sheet "${spec.sheet}" has no campaigns.`, fix: 'Add at least one campaign row (campaign_id, campaign_name, channel, …).' });
    if (spec.key !== 'event' && spec.key !== 'campaigns' && t.rows.length === 0)
      warnings.push({ level: 'warning', sheet: spec.sheet, column: '(all rows)', message: `Sheet "${spec.sheet}" has no rows; metrics that need it will show as not available.`, fix: 'Add rows if you have this data; otherwise nothing to do.' });

    // ---- cell-level checks, aggregated per (column, problem)
    const bad = new Map<string, { column: string; message: string; level: 'error' | 'warning'; rows: number[]; values: Set<string> }>();
    const note = (column: string, message: string, level: 'error' | 'warning', i: number, value?: unknown) => {
      const k = `${column}|${message}`;
      if (!bad.has(k)) bad.set(k, { column, message, level, rows: [], values: new Set() });
      const b = bad.get(k)!; b.rows.push(rowNo(i)); if (value !== undefined && b.values.size < 5) b.values.add(String(value));
    };
    for (const col of spec.columns) {
      const j = colIdx.get(col.name);
      if (j === undefined) continue;
      t.rows.forEach((r, i) => {
        const v = r[j];
        if (isEmpty(v)) { if (col.notNull) note(col.name, col.type === 'id' ? 'missing ID' : 'missing value', 'error', i); return; }
        if (col.type === 'datetime' && !isValidTimestamp(v)) note(col.name, 'unparseable timestamp', 'error', i, v);
        if (col.type === 'date' && !(DATE_ONLY.test(String(v)) && isValidTimestamp(v))) note(col.name, 'unparseable date (expected YYYY-MM-DD)', 'error', i, v);
        if (col.type === 'number' && !(typeof v === 'number' ? Number.isFinite(v) : Number.isFinite(Number(v)))) note(col.name, 'not a number', 'error', i, v);
        if (col.allowed && !col.allowed.includes(String(v)))
          note(col.name, `value not in Field guide list (${col.allowed.join(', ')})`, col.onUnknown === 'error' ? 'error' : 'warning', i, v);
      });
    }
    for (const b of bad.values()) {
      const vals = b.values.size ? ` e.g. ${[...b.values].map(x => JSON.stringify(x)).join(', ')}` : '';
      const iss: Issue = { level: b.level, sheet: spec.sheet, column: b.column, rows: b.rows.slice(0, MAX_ROWS_LISTED), count: b.rows.length,
        message: `${b.message} in column "${b.column}" of sheet "${spec.sheet}" (${b.rows.length} row${b.rows.length === 1 ? '' : 's'})${vals}.`, fix: fixFor(b.message, b.column, spec) };
      (b.level === 'error' ? errors : warnings).push(iss);
    }

    // ---- stable IDs: repeats with identical content are import copies (fine); different content is suspicious
    if (spec.pk && colIdx.has(spec.pk)) {
      const j = colIdx.get(spec.pk)!;
      const first = new Map<string, string>();
      const conflict: number[] = [];
      t.rows.forEach((r, i) => {
        if (isEmpty(r[j])) return;
        const id = String(r[j]); const body = JSON.stringify(r);
        if (!first.has(id)) first.set(id, body); else if (first.get(id) !== body) conflict.push(rowNo(i));
      });
      if (conflict.length) warnings.push({ level: 'warning', sheet: spec.sheet, column: spec.pk, rows: conflict.slice(0, MAX_ROWS_LISTED), count: conflict.length,
        message: `${conflict.length} row(s) repeat an existing ${spec.pk} with different content; the first occurrence is kept.`, fix: `Give each row its own ${spec.pk}, or delete the extra rows (listed).` });
    }
  }

  // ---- event-level consistency
  const ev = tables.event;
  if (ev && ev.t.rows.length === 1) {
    const o = Object.fromEntries(ev.t.columns.map((c, i) => [c, ev.t.rows[0][i]]));
    if (Number.isFinite(ts(o.event_starts_at)) && Number.isFinite(ts(o.event_ends_at)) && ts(o.event_ends_at) < ts(o.event_starts_at))
      errors.push({ level: 'error', sheet: ev.spec.sheet, column: 'event_ends_at', message: 'event_ends_at is before event_starts_at.', fix: 'Set event_ends_at to the same moment as event_starts_at or later.' });
    if (Number.isFinite(ts(o.history_start)) && Number.isFinite(ts(o.history_end)) && ts(o.history_end) < ts(o.history_start))
      errors.push({ level: 'error', sheet: ev.spec.sheet, column: 'history_end', message: 'history_end is before history_start.', fix: 'Set history_end to the same moment as history_start or later.' });
    if (!isEmpty(o.timezone) && String(o.timezone) !== SUPPORTED_TIMEZONE)
      warnings.push({ level: 'warning', sheet: ev.spec.sheet, column: 'timezone', message: `timezone "${o.timezone}" differs from ${SUPPORTED_TIMEZONE}; dates are still computed as end-of-day ${SUPPORTED_TIMEZONE}, and timestamps without an offset are read as +05:30.`, fix: 'Use Asia/Kolkata, or make sure every timestamp carries its own offset (e.g. +05:30).' });
    if (!isEmpty(o.currency) && String(o.currency) !== SUPPORTED_CURRENCY)
      warnings.push({ level: 'warning', sheet: ev.spec.sheet, column: 'currency', message: `currency "${o.currency}" differs from ${SUPPORTED_CURRENCY}; spend columns are named *_inr and are shown as ₹.`, fix: 'Use INR, or convert spend to INR before uploading.' });
  }

  // ---- references (warnings: the engine handles them, but the user should know)
  const ids = (key: string, col: string) => {
    const x = tables[key]; if (!x) return null;
    const j = x.t.columns.indexOf(col); if (j < 0) return null;
    return new Set(x.t.rows.map(r => r[j]).filter(v => !isEmpty(v)).map(String));
  };
  const ref = (key: string, col: string, targetKey: string, targetCol: string, consequence: string) => {
    const x = tables[key]; const target = ids(targetKey, targetCol);
    if (!x || !target) return;
    const j = x.t.columns.indexOf(col); if (j < 0) return;
    const rowNo = (i: number) => ctx.rowNumbers?.[key]?.[i] ?? i + 2;
    const miss: number[] = [];
    x.t.rows.forEach((r, i) => { if (!isEmpty(r[j]) && !target.has(String(r[j]))) miss.push(rowNo(i)); });
    if (miss.length) warnings.push({ level: 'warning', sheet: x.spec.sheet, column: col, rows: miss.slice(0, MAX_ROWS_LISTED), count: miss.length,
      message: `${miss.length} row(s) reference a ${targetCol} not found in "${tables[targetKey].spec.sheet}"; ${consequence}`, fix: `Correct the ${col} in the rows listed, or add the missing ${targetCol} rows to "${tables[targetKey].spec.sheet}".` });
  };
  ref('registrations', 'person_id', 'people', 'person_id', 'person type is unknown, so they are not counted as external.');
  ref('checkins', 'person_id', 'people', 'person_id', 'person type is unknown, so they are not counted as visitors.');
  ref('regHistory', 'registration_id', 'registrations', 'registration_id', 'these status versions are ignored.');
  ref('daily', 'campaign_id', 'campaigns', 'campaign_id', 'their spend counts in totals but in no campaign.');
  ref('registrations', 'campaign_id', 'campaigns', 'campaign_id', 'they count in totals but in no campaign.');

  // registrations created before the person's first_seen_at (the Field guide says identity comes first) — warning only
  const reg = tables.registrations, ppl = tables.people;
  if (reg && ppl) {
    const pj = ppl.t.columns.indexOf('person_id'), fj = ppl.t.columns.indexOf('first_seen_at');
    const rpj = reg.t.columns.indexOf('person_id'), rtj = reg.t.columns.indexOf('registered_at');
    if (pj >= 0 && fj >= 0 && rpj >= 0 && rtj >= 0) {
      const seen = new Map<string, number>();
      for (const r of ppl.t.rows) if (!isEmpty(r[pj]) && !seen.has(String(r[pj]))) seen.set(String(r[pj]), ts(r[fj]));
      const early: number[] = [];
      reg.t.rows.forEach((r, i) => { const f = seen.get(String(r[rpj])); const t = ts(r[rtj]); if (f !== undefined && Number.isFinite(f) && Number.isFinite(t) && t < f) early.push(ctx.rowNumbers?.registrations?.[i] ?? i + 2); });
      if (early.length) warnings.push({ level: 'warning', sheet: reg.spec.sheet, column: 'registered_at', rows: early.slice(0, MAX_ROWS_LISTED), count: early.length,
        message: `${early.length} registration(s) are dated before the person's first_seen_at in "${ppl.spec.sheet}"; they are kept as-is, so a campaign can show more registrations than identified people on dates in between.`, fix: 'Check first_seen_at for these people; no action is needed if they really registered first.' });
    }
  }

  return { errors, warnings };
}

function fixFor(problem: string, column: string, spec: SheetSpec): string {
  if (problem === 'missing ID') return `Fill in a unique ${column} in every row listed.`;
  if (problem === 'missing value') return `Fill in ${column} in every row listed.`;
  if (problem.startsWith('unparseable timestamp')) return `Write ${column} as YYYY-MM-DD HH:MM:SS (optionally +05:30) or as an Excel date-time cell.`;
  if (problem.startsWith('unparseable date')) return `Write ${column} as YYYY-MM-DD or as an Excel date cell.`;
  if (problem === 'not a number') return `Enter a plain number in ${column} (no ₹ sign, commas as text or words).`;
  const allowed = spec.columns.find(c => c.name === column)?.allowed;
  if (allowed) return `Use one of these values in ${column}, spelled exactly: ${allowed.join(', ')}.`;
  return `Correct ${column} in the rows listed.`;
}

/** Add any missing optional columns (as empty values) so the engine sees a consistent shape. */
export function fillMissingColumns(pack: SourcePack): SourcePack {
  const out: SourcePack = { ...pack };
  for (const spec of SHEETS) {
    const t = (pack[spec.key] as RawTable | undefined) ?? { columns: [], rows: [] };
    const missing = spec.columns.map(c => c.name).filter(n => !t.columns.includes(n));
    out[spec.key] = missing.length ? { columns: [...t.columns, ...missing], rows: t.rows.map(r => [...r, ...missing.map(() => null)]) } : t;
  }
  return out;
}
