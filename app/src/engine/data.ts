// Source data model + cleaning rules.
// Every rule here comes from the dataset's own "Read me" / "Field guide" sheets:
//  - exact repeated stable IDs are import copies -> count once
//  - histories are full-state versions -> pick latest version at or before the snapshot
//  - names are display labels; IDs are identity
//  - a snapshot date means end of that day in Asia/Kolkata; later outcomes must never leak into earlier snapshots

import { NUMERIC_COLUMNS } from './schema';

export type Row = Record<string, any>;
export type TableKey =
  | 'targets' | 'campaigns' | 'daily' | 'people' | 'interactions'
  | 'registrations' | 'regHistory' | 'checkins';

export const TABLE_KEYS: TableKey[] = ['targets', 'campaigns', 'daily', 'people', 'interactions', 'registrations', 'regHistory', 'checkins'];

// Stable ID per table (used for dedup + edits)
export const PK: Record<TableKey, string> = {
  targets: 'target_version',
  campaigns: 'campaign_id',
  daily: 'activity_id',
  people: 'person_id',
  interactions: 'interaction_id',
  registrations: 'registration_id',
  regHistory: 'history_id',
  checkins: 'event_id',
};

export const TABLE_LABEL: Record<TableKey, string> = {
  targets: 'Targets', campaigns: 'Campaigns', daily: 'Daily Marketing', people: 'People',
  interactions: 'Interest and Engagement', registrations: 'Registrations',
  regHistory: 'Registration History', checkins: 'Check-ins',
};

export interface RawTable { columns: string[]; rows: any[][] }
export interface SourcePack {
  event: RawTable; fieldGuide: any[][]; readme: string[];
  [k: string]: any;
}

export interface Edit {
  id: string;
  at: string;            // ISO time the edit was made
  by: string;            // 'user' | 'ai' (ai edits always need user confirmation first)
  table: TableKey;
  op: 'update' | 'insert' | 'delete';
  key?: string;          // stable id of row for update/delete
  values?: Row;          // changed fields (update) or full row (insert)
  note?: string;
  /** display name of the person who made the edit (from the "You are" selector) */
  actor?: string;
  /** values before the edit: changed fields (update), the removed row (delete), or derived state (e.g. previous status) */
  before?: Row | null;
  /** one-line human description for the edit log */
  summary?: string;
}

export interface Dataset {
  event: Row;
  tables: Record<TableKey, Row[]>;
  /** import-copy duplicates removed per table (for transparency) */
  duplicatesRemoved: Record<TableKey, number>;
  fieldGuide: { table: string; field: string; type: string; meaning: string }[];
  readme: string[];
}

export function toObjects(t: RawTable): Row[] {
  return t.rows.map(r => {
    const o: Row = {};
    t.columns.forEach((c, i) => { o[c] = r[i] ?? null; });
    return o;
  });
}

function coerce(row: Row): Row {
  for (const k of Object.keys(row)) {
    if (NUMERIC_COLUMNS.has(k) && row[k] !== null && row[k] !== '') row[k] = Number(row[k]);
  }
  return row;
}

/** Apply user edits on top of the original source rows, then deduplicate import copies by stable ID. */
export function buildDataset(src: SourcePack, edits: Edit[] = []): Dataset {
  const tables = {} as Record<TableKey, Row[]>;
  const duplicatesRemoved = {} as Record<TableKey, number>;
  for (const k of TABLE_KEYS) {
    // a table absent from the pack (e.g. an optional sheet) is an empty table, never an error here
    let rows = src[k] ? toObjects(src[k] as RawTable).map(coerce) : [];
    const pk = PK[k];
    for (const e of edits.filter(x => x.table === k)) {
      if (e.op === 'insert' && e.values) rows.push(coerce({ ...e.values }));
      else if (e.op === 'update' && e.key != null && e.values) rows = rows.map(r => (String(r[pk]) === String(e.key) ? coerce({ ...r, ...e.values }) : r));
      else if (e.op === 'delete' && e.key != null) rows = rows.filter(r => String(r[pk]) !== String(e.key));
    }
    const seen = new Set<string>();
    const out: Row[] = [];
    for (const r of rows) {
      const id = String(r[pk]);
      if (seen.has(id)) continue; // exact repeated stable ID = import retry copy
      seen.add(id);
      out.push(r);
    }
    duplicatesRemoved[k] = rows.length - out.length;
    tables[k] = out;
  }
  const ev = toObjects(src.event)[0];
  return {
    event: ev,
    tables,
    duplicatesRemoved,
    fieldGuide: (src.fieldGuide || []).map((r: any[]) => ({ table: r[0], field: r[1], type: r[2], meaning: r[3] })),
    readme: src.readme || [],
  };
}

// ---------- time helpers (all snapshots are end-of-day IST) ----------
export const IST_OFFSET = '+05:30';
export function cutoffMs(asOf: string): number {
  return Date.parse(`${asOf}T23:59:59.999${IST_OFFSET}`);
}
export function ts(v: any): number {
  if (!v) return NaN;
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return Date.parse(`${s}T23:59:59.999${IST_OFFSET}`); // a daily aggregate is available at end of its day
  // explicit offset (+hh:mm, -hh:mm, Z) is respected; a naive timestamp is IST per the Field guide
  return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s}${IST_OFFSET}`);
}
export function istDate(v: any): string {
  // YYYY-MM-DD of a timestamp in IST
  const ms = ts(v);
  if (!isFinite(ms)) return ''; // unparseable / empty: never throw, never invent a date
  const d = new Date(ms + 330 * 60000);
  return d.toISOString().slice(0, 10);
}
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/** Calendar days (IST) the event runs, derived from the Event sheet — any length, never assumed. */
export function eventDays(event: Row): string[] {
  const a = istDate(event.event_starts_at), b = istDate(event.event_ends_at);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b) || b < a) return [];
  const out: string[] = [];
  for (let d = a; d <= b; d = addDays(d, 1)) out.push(d);
  return out;
}
