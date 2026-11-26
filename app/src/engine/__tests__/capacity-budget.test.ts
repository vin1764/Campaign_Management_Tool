// M2: venue capacity as an assumption (unset = unchanged behaviour), and a budget change as a data edit flowing into
// pacing, flags and the copilot. Both datasets.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSUMPTIONS, validateAssumptions, withDefaults, type Assumptions } from '../config';
import { buildDataset, type SourcePack } from '../data';
import { targetEdit } from '../edits';
import { diagnose, leaks } from '../insights';
import { snapshot } from '../metrics';
import { TOOLS, type ToolContext } from '../../copilot/tools';
import { seedWorkspace } from '../workspace';
import { generated, repoFile } from './helpers';

const src25 = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const who = { by: 'user' as const, actor: 'Grader (test)', now: '2026-01-01T00:00:00.000Z' };
const withCap = (cap: number | null): Assumptions => ({ ...withDefaults(DEFAULT_ASSUMPTIONS), venueCapacityPerDay: cap });
const overviewTool = (ds: ReturnType<typeof buildDataset>, asOf: string, A?: Assumptions) => {
  const s = snapshot(ds, asOf, A);
  const ctx = { ds, s, asOf, ws: seedWorkspace(), datasetLabel: 'test' } as unknown as ToolContext;
  return TOOLS.find(t => t.name === 'get_overview')!.run(ctx, {}) as any;
};

describe.each([['2025', () => src25], ['2026 generated', generated]] as const)('venue capacity (%s)', (_n, get) => {
  const ds = buildDataset(get());
  const start = String(ds.event.event_starts_at).slice(0, 10);
  const pre = (() => { const d = new Date(`${start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 3); return d.toISOString().slice(0, 10); })();
  const end = String(ds.event.history_end).slice(0, 10);

  it('not set (default) → nothing changes, and the waitlist leak says capacity is not in the data', () => {
    expect(DEFAULT_ASSUMPTIONS.venueCapacityPerDay).toBeNull();
    for (const d of [pre, end]) {
      expect(JSON.stringify(snapshot(ds, d, withCap(null)))).toBe(JSON.stringify(snapshot(ds, d)));
      expect(snapshot(ds, d).projection.capacity).toBeNull();
    }
    expect(leaks(ds, end).find(l => l.key === 'waitlist_stuck')!.why).toMatch(/not in the source data/);
    expect(overviewTool(ds, end).venue_capacity.per_day).toBeNull();
  });

  it('pre-event: a capacity below the projected peak caps the projection and says so', () => {
    const free = snapshot(ds, pre).projection;
    const days = snapshot(ds, pre).eventDays.length;
    const peak = Math.ceil(free.projectedVisitors / days);
    const tight = snapshot(ds, pre, withCap(Math.max(1, peak - 10))).projection;
    expect(tight.capacity).toMatchObject({ basis: 'projected', binds: true, peakDay: peak });
    expect(tight.projectedVisitors).toBe(Math.max(1, peak - 10) * days);
    expect(tight.capacity!.cappedBy).toBe(free.projectedVisitors - tight.projectedVisitors);
    expect(tight.assumptionsUsed.join(' ')).toMatch(/capacity binds; projection capped/);
    const roomy = snapshot(ds, pre, withCap(peak + 1000)).projection;
    expect(roomy.projectedVisitors).toBe(free.projectedVisitors);
    expect(roomy.capacity!.binds).toBe(false);
    expect(leaks(ds, pre, withCap(peak + 1000)).find(l => l.key === 'waitlist_stuck')!.why).toMatch(/does not bind on the projected peak day/);
  });

  it('after the event: compares the actual peak day; visitors (actuals) are never capped', () => {
    const s = snapshot(ds, end);
    const top = Math.max(...s.totals.visitorsByDay.map(d => d.visitors));
    const at = snapshot(ds, end, withCap(top));
    expect(at.totals.visitors).toBe(s.totals.visitors);
    expect(at.projection.capacity).toMatchObject({ basis: 'actual', peakDay: top, binds: true });
    expect(snapshot(ds, end, withCap(top + 1)).projection.capacity!.binds).toBe(false);
    const w = leaks(ds, end, withCap(top + 1)).find(l => l.key === 'waitlist_stuck')!;
    expect(w.why).toMatch(/does not bind on the actual peak day/);
    expect(w.why).not.toMatch(/not in the source data/);
    const o = overviewTool(ds, end, withCap(top + 1));
    expect(o.venue_capacity).toMatchObject({ per_day_assumption: top + 1, peak_day: top, binds: false });
  });
});

describe('venue capacity validation', () => {
  it('empty (null) or a positive whole number', () => {
    for (const ok of [null, 1, 1800]) expect(validateAssumptions(withCap(ok))).toEqual([]);
    for (const bad of [0, -5, 1.5, NaN]) expect(validateAssumptions(withCap(bad)).join(' ')).toMatch(/Venue capacity/);
  });
});

describe.each([['2025', () => src25], ['2026 generated', generated]] as const)('budget target change (data edit) flows everywhere (%s)', (_n, get) => {
  const ds = buildDataset(get());
  const mid = (() => { const s = String(ds.event.history_start).slice(0, 10), e = String(ds.event.event_starts_at).slice(0, 10); const a = Date.parse(s), b = Date.parse(e); return new Date(a + (b - a) * 0.6).toISOString().slice(0, 10); })();
  const s0 = snapshot(ds, mid);
  const tgt = s0.targets!;
  it('a much smaller budget → pacing flag, budget share, the copilot\'s overview all change at once', () => {
    const small = Math.max(1, Math.round(s0.totals.spend / 2));
    const ds2 = buildDataset(get(), [targetEdit(ds, tgt.target_version, { marketing_budget_inr: small }, who)]);
    const s2 = snapshot(ds2, mid);
    expect(s2.totals.budget).toBe(small);
    expect(s2.totals.budget).not.toBe(s0.totals.budget);
    expect(diagnose(s2).flags.some(f => f.kind === 'budget pacing')).toBe(true);
    expect(s2.series.at(-1)!.budget).toBe(small);
    expect(overviewTool(ds2, mid).totals.budget_inr).toBe(small);
    expect(overviewTool(ds2, mid).targets_in_force.budget_inr).toBe(small);
  });
  it('a zero budget with spend → the high "zero approved budget" flag', () => {
    const ds3 = buildDataset(get(), [targetEdit(ds, tgt.target_version, { marketing_budget_inr: 0 }, who)]);
    const f = diagnose(snapshot(ds3, mid)).flags.find(x => x.kind === 'budget pacing');
    expect(f?.severity).toBe('high');
  });
});
