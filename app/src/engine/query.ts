// Safe, generic aggregation over the CLEANED dataset — lets the copilot answer questions nobody pre-built a chart for,
// without ever letting the language model do arithmetic or see raw duplicates.
import { cutoffMs, istDate, ts, type Dataset, type Row } from './data';
import { personTypes, statusAsOf } from './metrics';

export type QTable = 'people' | 'registrations' | 'checkins' | 'interactions' | 'daily' | 'campaigns' | 'targets';
export interface QFilter { field: string; op: 'eq' | 'neq' | 'in' | 'contains' | 'gte' | 'lte' | 'gt' | 'lt' | 'is_null' | 'not_null'; value?: any }
export interface QMetric { agg: 'count' | 'count_distinct' | 'sum' | 'avg' | 'min' | 'max'; field?: string }
export interface QSpec {
  table: QTable; as_of?: string; filters?: QFilter[]; group_by?: string[]; metrics?: QMetric[];
  mode?: 'aggregate' | 'rows'; sort_by?: string; sort_dir?: 'asc' | 'desc'; limit?: number; date_from?: string; date_to?: string;
}

export const TIME_FIELD: Record<QTable, string | null> = {
  people: 'first_seen_at', registrations: 'registered_at', checkins: 'occurred_at', interactions: 'occurred_at',
  daily: 'activity_date', campaigns: null, targets: 'effective_at',
};

/** Fields available per table (source fields + derived helpers), shown to the model in the catalog tool. */
export function tableFields(ds: Dataset): Record<QTable, string[]> {
  const cols = (k: keyof Dataset['tables']) => Object.keys(ds.tables[k][0] || {});
  return {
    people: cols('people'),
    registrations: [...cols('registrations'), 'status_as_of', 'person_type', 'date', 'week'],
    checkins: [...cols('checkins'), 'person_type', 'date', 'hour'],
    interactions: [...cols('interactions'), 'person_type', 'date', 'week'],
    daily: [...cols('daily'), 'week'],
    campaigns: cols('campaigns'),
    targets: cols('targets'),
  };
}

/** Hour of day in IST (0-23), or null if the timestamp can't be parsed — never read off the raw string. */
export function istHour(v: any): number | null {
  const ms = ts(v);
  return isFinite(ms) ? new Date(ms + 330 * 60000).getUTCHours() : null;
}

function weekOf(d: string) { // ISO week starting Monday, label = Monday date
  const dt = new Date(`${d}T00:00:00Z`); const wd = (dt.getUTCDay() + 6) % 7; dt.setUTCDate(dt.getUTCDate() - wd); return dt.toISOString().slice(0, 10);
}

export function rowsFor(ds: Dataset, table: QTable, asOf?: string): Row[] {
  const types = personTypes(ds);
  const tf = TIME_FIELD[table];
  const key = table === 'registrations' ? 'registrations' : table;
  let rows: Row[] = (ds.tables as any)[key].map((r: Row) => ({ ...r }));
  if (asOf && tf) { const c = cutoffMs(asOf); rows = rows.filter(r => ts(r[tf]) <= c); }
  if (table === 'registrations') {
    const st = statusAsOf(ds, asOf || '2999-12-31');
    rows.forEach(r => { r.status_as_of = st.get(r.registration_id)?.status ?? 'interested'; r.person_type = types.get(String(r.person_id)); r.date = istDate(r.registered_at); r.week = weekOf(r.date); });
  }
  if (table === 'checkins') rows.forEach(r => { r.person_type = types.get(String(r.person_id)); r.date = istDate(r.occurred_at); r.hour = istHour(r.occurred_at); });
  if (table === 'interactions') rows.forEach(r => { r.person_type = types.get(String(r.person_id)); r.date = istDate(r.occurred_at); r.week = weekOf(r.date); });
  if (table === 'daily') rows.forEach(r => { r.week = weekOf(String(r.activity_date)); });
  return rows;
}

function match(r: Row, f: QFilter): boolean {
  const v = r[f.field];
  const num = (x: any) => (typeof x === 'number' ? x : isNaN(Number(x)) ? String(x) : Number(x));
  const cmpVal = (x: any) => (/^\d{4}-\d{2}-\d{2}/.test(String(x)) ? String(x) : num(x));
  switch (f.op) {
    case 'eq': return String(v ?? '').toLowerCase() === String(f.value ?? '').toLowerCase();
    case 'neq': return String(v ?? '').toLowerCase() !== String(f.value ?? '').toLowerCase();
    case 'in': return (Array.isArray(f.value) ? f.value : String(f.value).split(',')).map((x: any) => String(x).trim().toLowerCase()).includes(String(v ?? '').toLowerCase());
    case 'contains': return String(v ?? '').toLowerCase().includes(String(f.value ?? '').toLowerCase());
    case 'gte': return cmpVal(v) >= cmpVal(f.value);
    case 'lte': return cmpVal(v) <= cmpVal(f.value);
    case 'gt': return cmpVal(v) > cmpVal(f.value);
    case 'lt': return cmpVal(v) < cmpVal(f.value);
    case 'is_null': return v == null || v === '';
    case 'not_null': return !(v == null || v === '');
  }
  return true;
}

export function runQuery(ds: Dataset, q: QSpec) {
  const fields = tableFields(ds)[q.table];
  if (!fields) return { error: `Unknown table '${q.table}'. Valid: ${Object.keys(TIME_FIELD).join(', ')}` };
  const bad = [...(q.filters || []).map(f => f.field), ...(q.group_by || []), ...(q.metrics || []).map(m => m.field).filter(Boolean) as string[]].filter(f => !fields.includes(f));
  if (bad.length) return { error: `Unknown field(s) for ${q.table}: ${bad.join(', ')}. Valid fields: ${fields.join(', ')}` };
  let rows = rowsFor(ds, q.table, q.as_of);
  const tf = TIME_FIELD[q.table];
  if (tf && q.date_from) rows = rows.filter(r => (q.table === 'daily' ? String(r[tf]) : istDate(r[tf])) >= q.date_from!);
  if (tf && q.date_to) rows = rows.filter(r => (q.table === 'daily' ? String(r[tf]) : istDate(r[tf])) <= q.date_to!);
  for (const f of q.filters || []) rows = rows.filter(r => match(r, f));
  const limit = Math.min(q.limit ?? (q.mode === 'rows' ? 20 : 50), 200);
  if (q.mode === 'rows') {
    if (q.sort_by) rows.sort((a, b) => (a[q.sort_by!] > b[q.sort_by!] ? 1 : -1) * (q.sort_dir === 'desc' ? -1 : 1));
    return { table: q.table, as_of: q.as_of ?? 'all data', total_matching: rows.length, rows: rows.slice(0, limit), truncated: rows.length > limit };
  }
  const metrics = q.metrics?.length ? q.metrics : [{ agg: 'count' as const }];
  const gb = q.group_by || [];
  const groups = new Map<string, Row[]>();
  for (const r of rows) { const k = JSON.stringify(gb.map(g => r[g] ?? null)); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(r); }
  const out = [...groups.entries()].map(([k, rs]) => {
    const o: Row = {}; JSON.parse(k).forEach((v: any, i: number) => { o[gb[i]] = v; });
    for (const m of metrics) {
      const name = m.field ? `${m.agg}_${m.field}` : m.agg;
      const vals = m.field ? rs.map(r => r[m.field!]).filter(v => v != null && v !== '') : [];
      const nums = vals.map(Number).filter(n => !isNaN(n));
      o[name] = m.agg === 'count' ? rs.length
        : m.agg === 'count_distinct' ? new Set(vals.map(String)).size
        : m.agg === 'sum' ? nums.reduce((a, b) => a + b, 0)
        : m.agg === 'avg' ? (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null)
        : m.agg === 'min' ? (vals.length ? vals.reduce((a, b) => (a < b ? a : b)) : null)
        : (vals.length ? vals.reduce((a, b) => (a > b ? a : b)) : null);
    }
    return o;
  });
  const sk = q.sort_by || (metrics[0].field ? `${metrics[0].agg}_${metrics[0].field}` : metrics[0].agg);
  out.sort((a, b) => ((a[sk] ?? 0) > (b[sk] ?? 0) ? 1 : -1) * (q.sort_dir === 'asc' ? 1 : -1));
  return { table: q.table, as_of: q.as_of ?? 'all data', rows_considered: rows.length, groups: out.length, result: out.slice(0, limit), truncated: out.length > limit,
    note: q.table === 'daily' ? 'Daily marketing metrics are anonymous event counts (not unique people).' : undefined };
}

/** Tiny safe arithmetic evaluator: numbers, + - * / ( ) % and ^. No identifiers, no eval(). */
export function calculate(expr: string): { expression: string; result: number } | { error: string } {
  const s = expr.replace(/,/g, '').replace(/₹/g, '').replace(/\s+/g, '');
  if (!/^[0-9+\-*/().%^]+$/.test(s)) return { error: 'Only numbers and + - * / ( ) ^ % are allowed.' };
  let i = 0;
  const peek = () => s[i];
  const num = (): number => { let j = i; while (/[0-9.]/.test(s[i] ?? '')) i++; const v = parseFloat(s.slice(j, i)); if (isNaN(v)) throw new Error('bad number'); return v; };
  const factor = (): number => {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '(') { i++; const v = expr0(); if (s[i++] !== ')') throw new Error('missing )'); return post(v); }
    return post(num());
  };
  const post = (v: number): number => { if (peek() === '%') { i++; return v / 100; } return v; };
  const power = (): number => { const b = factor(); if (peek() === '^') { i++; return Math.pow(b, power()); } return b; };
  const term = (): number => { let v = power(); while (peek() === '*' || peek() === '/') { const op = s[i++]; const r = power(); if (op === '/' && r === 0) throw new Error('division by zero'); v = op === '*' ? v * r : v / r; } return v; };
  const expr0 = (): number => { let v = term(); while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; } return v; };
  try { const v = expr0(); if (i !== s.length) throw new Error('unexpected input'); if (!Number.isFinite(v)) throw new Error('result is not a finite number'); return { expression: expr, result: Math.round(v * 1e6) / 1e6 }; }
  catch (e: any) { return { error: `Could not evaluate: ${e.message}` }; }
}
