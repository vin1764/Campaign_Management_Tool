// M3: every upload problem names the sheet and the column (or "(whole sheet)" / "(all rows)") and says how to fix it.
import { describe, expect, it } from 'vitest';
import type { RawTable, SourcePack } from '../data';
import { importAttendeeXlsx } from '../importXlsx';
import { validateSourcePack, type Issue } from '../validate';
import { clone, generated, packToXlsx, setCell } from './helpers';

const base = generated();
const T = (p: SourcePack, k: string) => p[k] as RawTable;
const mutate = (fn: (p: SourcePack) => void) => { const p = clone(base); fn(p); return p; };
const dropCol = (p: SourcePack, k: string, col: string) => { const t = T(p, k); const j = t.columns.indexOf(col); t.columns.splice(j, 1); t.rows.forEach(r => r.splice(j, 1)); };

const broken: [string, () => Issue[]][] = [
  ['unreadable file', () => { const r = importAttendeeXlsx(new Uint8Array([1, 2, 3, 4])); return r.ok ? [] : r.errors; }],
  ['required sheet missing + no Read me / Field guide', () => { const r = importAttendeeXlsx(packToXlsx(base, { omit: ['People'] })); return [...(r.ok ? [] : r.errors), ...r.warnings]; }],
  ['header only sheets', () => { const r = importAttendeeXlsx(packToXlsx(base, { headerOnly: ['Interactions', 'Check-ins'] })); return [...(r.ok ? [] : r.errors), ...r.warnings]; }],
  ['required + optional column missing, duplicate column', () => validateSourcePack(mutate(p => { dropCol(p, 'registrations', 'registered_at'); dropCol(p, 'campaigns', 'objective'); T(p, 'people').columns.push('person_type'); T(p, 'people').rows.forEach(r => r.push(null)); })).errors],
  ['bad cells: missing id, bad timestamp, bad date, not a number, value not in list', () => { const p = mutate(q => { setCell(q, 'people', 0, 'person_id', null); setCell(q, 'checkins', 0, 'occurred_at', 'tomorrow-ish'); setCell(q, 'daily', 0, 'activity_date', '31/02/2026'); setCell(q, 'daily', 1, 'marketing_spend_inr', 'about 5k'); setCell(q, 'checkins', 1, 'result', 'maybe'); }); const v = validateSourcePack(p); return [...v.errors, ...v.warnings]; }],
  ['event rows, event dates reversed, timezone, currency', () => { const p = mutate(q => { const e = q.event; const j = (c: string) => e.columns.indexOf(c); e.rows[0][j('event_ends_at')] = '2000-01-01T00:00:00+05:30'; e.rows[0][j('history_end')] = '1999-01-01T00:00:00+05:30'; if (j('timezone') >= 0) e.rows[0][j('timezone')] = 'UTC'; if (j('currency') >= 0) e.rows[0][j('currency')] = 'USD'; }); const v = validateSourcePack(p); const two = validateSourcePack(mutate(q => { q.event.rows.push([...q.event.rows[0]]); })); return [...v.errors, ...v.warnings, ...two.errors]; }],
  ['no campaigns, dangling references, conflicting duplicate ids', () => { const v = validateSourcePack(mutate(q => { T(q, 'campaigns').rows = []; const t = T(q, 'people'); t.rows.push(t.rows[0].map((x, i) => (i === 0 || typeof x !== 'string' ? x : `${x}-changed`))); })); return [...v.errors, ...v.warnings]; }],
];

describe('upload messages say where and how to fix', () => {
  it.each(broken)('%s', (_n, get) => {
    const issues = get();
    expect(issues.length).toBeGreaterThan(0);
    for (const i of issues) {
      expect(i.sheet, i.message).toBeTruthy();
      expect(i.column, `${i.sheet}: ${i.message}`).toBeTruthy();
      expect(i.fix, `${i.sheet} › ${i.column}: ${i.message}`).toMatch(/\w{3,}/);
      if (i.rows?.length || (i.column && !i.column.startsWith('('))) expect(`${i.message} ${i.fix}`, i.message).toContain(i.column!);
    }
  });
});
