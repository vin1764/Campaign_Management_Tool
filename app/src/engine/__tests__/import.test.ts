// Dataset import: attendee-format .xlsx -> SourcePack, with validation that never yields partial numbers.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, TABLE_KEYS, toObjects, type SourcePack } from '../data';
import { importAttendeeXlsx } from '../importXlsx';
import { snapshot } from '../metrics';
import { diagnose, leaks, signalLifts } from '../insights';
import { validateSourcePack } from '../validate';
import { clone, generated, packToXlsx, repoFile, setCell } from './helpers';

const src = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const original = importAttendeeXlsx(readFileSync(repoFile('data/attendee.xlsx')));

describe('import data/attendee.xlsx', () => {
  it('succeeds with no errors and no warnings', () => {
    expect(original.ok).toBe(true);
    if (original.ok) expect(original.warnings).toEqual([]);
  });

  it('produces the same pack as source.json, cell for cell', () => {
    if (!original.ok) throw new Error('import failed');
    for (const k of ['event', ...TABLE_KEYS]) {
      expect(original.pack[k].columns, k).toEqual(src[k].columns);
      expect(toObjects(original.pack[k]), k).toEqual(toObjects(src[k]));
    }
    expect(original.pack.fieldGuide).toEqual(src.fieldGuide);
    expect(original.pack.readme).toEqual(src.readme);
  });

  it('snapshots, diagnosis and leaks equal the ones built from source.json (pre-event, event day, post-event)', () => {
    if (!original.ok) throw new Error('import failed');
    const a = buildDataset(original.pack), b = buildDataset(src);
    expect(a.duplicatesRemoved).toEqual(b.duplicatesRemoved);
    for (const d of ['2025-02-01', '2025-03-15', '2025-04-12', '2025-04-20']) {
      const sa = snapshot(a, d), sb = snapshot(b, d);
      expect(sa, d).toEqual(sb);
      expect(diagnose(sa), d).toEqual(diagnose(sb));
      expect(leaks(a, d), d).toEqual(leaks(b, d));
    }
    expect(signalLifts(a)).toEqual(signalLifts(b));
    // the verified 2025 headline numbers (regression pins — tests are the only place they may appear)
    const s = snapshot(a, '2025-04-20');
    expect([s.totals.identified, s.totals.registered, s.totals.visitors, s.totals.spend]).toEqual([3625, 2800, 2050, 274000]);
  });

  it('source.json itself passes validation', () => {
    const v = validateSourcePack(src);
    expect(v.errors).toEqual([]);
    expect(v.warnings).toEqual([]);
  });
});

describe('import validation (errors block the dataset, no partial numbers)', () => {
  const failsWith = (buf: Uint8Array, re: RegExp) => {
    const r = importAttendeeXlsx(buf);
    expect(r.ok).toBe(false);
    if (r.ok) return [];
    expect('pack' in r).toBe(false);
    expect(r.errors.map(e => e.message).join('\n')).toMatch(re);
    return r.errors;
  };

  it('round-trips the generated dataset through an xlsx with text dates', () => {
    const p = generated();
    const r = importAttendeeXlsx(packToXlsx(p));
    expect(r.ok).toBe(true);
    if (r.ok) expect(snapshot(buildDataset(r.pack), '2026-03-10')).toEqual(snapshot(buildDataset(p), '2026-03-10'));
  });

  it('missing required sheet', () => {
    const errs = failsWith(packToXlsx(generated(), { omit: ['Check-ins'] }), /Required sheet "Check-ins" is missing/);
    expect(errs[0].sheet).toBe('Check-ins');
  });

  it('missing required column, named with its sheet', () => {
    const p = generated();
    p.registrations.columns[p.registrations.columns.indexOf('registered_at')] = 'registered_on';
    const errs = failsWith(packToXlsx(p), /Required column "registered_at" is missing from sheet "Registrations"/);
    expect(errs.find(e => e.column === 'registered_at')?.sheet).toBe('Registrations');
  });

  it('missing IDs, with spreadsheet row numbers', () => {
    const p = generated();
    setCell(p, 'checkins', 4, 'event_id', null);
    setCell(p, 'checkins', 9, 'event_id', '');
    const errs = failsWith(packToXlsx(p), /missing ID in column "event_id" of sheet "[^"]+" \(2 rows\)/);
    expect(errs.find(e => e.column === 'event_id')?.rows).toEqual([6, 11]); // header is row 1, data row 0 is row 2
  });

  it('unparseable timestamps', () => {
    const p = generated();
    setCell(p, 'people', 0, 'first_seen_at', 'last tuesday');
    setCell(p, 'registrations', 3, 'registered_at', '2026-02-30T10:00:00+05:30');
    const errs = failsWith(packToXlsx(p), /unparseable timestamp in column "first_seen_at"/);
    expect(errs.map(e => `${e.sheet}.${e.column}`)).toEqual(expect.arrayContaining(['People.first_seen_at', 'Registrations.registered_at']));
  });

  it('unknown registration status is an error (it would silently drop out of status totals)', () => {
    const p = generated();
    setCell(p, 'regHistory', 0, 'status', 'Confirmed!');
    failsWith(packToXlsx(p), /value not in Field guide list .* in column "status"/);
  });

  it('non-numeric spend and an event with two rows block; a non-IST timezone only warns', () => {
    const p = generated();
    setCell(p, 'daily', 2, 'marketing_spend_inr', 'about 2k');
    p.event.rows.push(clone(p.event.rows[0]));
    failsWith(packToXlsx(p), /not a number in column "marketing_spend_inr"[\s\S]*exactly one data row|exactly one data row[\s\S]*not a number/);
    const q = generated();
    setCell(q, 'event', 0, 'timezone', 'Europe/London');
    const r = importAttendeeXlsx(packToXlsx(q)); // a non-IST timezone is a warning, never a block
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.warnings.map(w => w.message).join('\n')).toMatch(/timezone "Europe\/London" differs from Asia\/Kolkata/);
  });

  it('registrations dated before the person\'s first_seen_at: warning with a count, never a block', () => {
    const p = generated();
    const reg = p.registrations, ppl = p.people;
    const pid = reg.rows[0][reg.columns.indexOf('person_id')];
    const i = ppl.rows.findIndex((r: unknown[]) => r[ppl.columns.indexOf('person_id')] === pid);
    setCell(p, 'people', i, 'first_seen_at', '2026-03-05T09:00:00+05:30'); // after the registration
    const r = importAttendeeXlsx(packToXlsx(p));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const w = r.warnings.find(x => /before the person's first_seen_at/.test(x.message))!;
    expect(w.count).toBe(1);
    expect(w.sheet).toBe('Registrations');
    expect(w.rows).toEqual([2]);
  });

  it('collects every problem in one pass', () => {
    const p = generated();
    setCell(p, 'people', 0, 'person_id', null);
    setCell(p, 'checkins', 0, 'occurred_at', 'n/a');
    const errs = failsWith(packToXlsx(p, { omit: ['Targets'] }), /Targets/);
    expect(new Set(errs.map(e => e.sheet))).toEqual(new Set(['Targets', 'People', 'Check-ins']));
  });

  it('a file that is not a workbook', () => {
    failsWith(new TextEncoder().encode('hello, not a spreadsheet'), /Required sheet|Not a readable/);
  });

  it('missing optional columns are warnings and filled with empty values', () => {
    const p = generated();
    const j = p.interactions.columns.indexOf('detail');
    p.interactions.columns.splice(j, 1);
    p.interactions.rows.forEach((r: unknown[]) => r.splice(j, 1));
    const r = importAttendeeXlsx(packToXlsx(p));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings.map(w => w.message).join('\n')).toMatch(/Optional column "detail" is missing/);
    expect(r.pack.interactions.columns).toContain('detail');
  });

  it('dangling references are warnings with their consequence', () => {
    const p = generated();
    setCell(p, 'checkins', 0, 'person_id', 'NOBODY');
    const r = importAttendeeXlsx(packToXlsx(p));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.warnings.map(w => w.message).join('\n')).toMatch(/not counted as visitors/);
  });
});
