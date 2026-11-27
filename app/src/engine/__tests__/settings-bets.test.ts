import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../data';
import { DEFAULT_ASSUMPTIONS, validateAssumptions, withDefaults } from '../config';
import { betKpiValue, BET_KPIS, seedBets, suggestBetStatus, validateBet, type Bet } from '../bets';
import { diagnose } from '../insights';
import { snapshot } from '../metrics';
import { normalizeWorkspace, seedWorkspace } from '../workspace';
import { fixture, generated, repoFile } from './helpers';

const ds25 = buildDataset(JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack);
const ds26 = buildDataset(generated());
const d26 = Object.keys(JSON.parse(readFileSync(fixture('generated-2026.expected.json'), 'utf8')).as_of).sort();
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe('settings: assumptions are validated, saved per workspace, and every screen recomputes', () => {
  it('defaults are valid; bad values are refused with a reason', () => {
    expect(validateAssumptions(DEFAULT_ASSUMPTIONS)).toEqual([]);
    const a = clone(DEFAULT_ASSUMPTIONS);
    a.expectedShowRate = 1.4; a.thresholds.scaleCostRatio = 3; a.elasticity.byChannel.paid_social = -1; a.personas[0].name = a.personas[1].name;
    const errs = validateAssumptions(a).join('\n');
    expect(errs).toMatch(/show-up rate must be between/);
    expect(errs).toMatch(/SCALE cost ratio must be below the STOP/);
    expect(errs).toMatch(/Saturation/);
    expect(errs).toMatch(/unique/);
  });
  it('changing a threshold changes decisions; changing the show-up assumption changes the pre-event projection', () => {
    const s = snapshot(ds25, '2025-04-20');
    const strict = { ...DEFAULT_ASSUMPTIONS, thresholds: { ...DEFAULT_ASSUMPTIONS.thresholds, stopCostRatio: 1.5 } };
    const before = diagnose(s).recommendations.filter(r => r.decision === 'STOP').length;
    const after = diagnose(snapshot(ds25, '2025-04-20', strict)).recommendations.filter(r => r.decision === 'STOP').length;
    expect(after).toBeGreaterThan(before);
    const lo = snapshot(ds25, '2025-03-15', { ...DEFAULT_ASSUMPTIONS, expectedShowRate: 0.5 }).projection.projectedVisitors;
    const hi = snapshot(ds25, '2025-03-15', { ...DEFAULT_ASSUMPTIONS, expectedShowRate: 0.9 }).projection.projectedVisitors;
    expect(hi).toBeGreaterThan(lo);
  });
  it('reset to defaults = withDefaults(undefined) and keeps every key', () => {
    expect(withDefaults(undefined)).toEqual(DEFAULT_ASSUMPTIONS);
    expect(Object.keys(withDefaults({ expectedShowRate: 0.5 }))).toEqual(Object.keys(DEFAULT_ASSUMPTIONS));
  });
});

describe('bets: a generic, data-driven object', () => {
  it('two placeholder bets are seeded as drafts with no numbers', () => {
    const w = seedWorkspace(ds25, '2025-04-20');
    expect(w.bets).toHaveLength(2);
    for (const b of w.bets!) {
      expect(b.status).toBe('draft');
      expect(b.name).toMatch(/draft — Part 1 pending/);
      expect(b.label).toBe('Sample');
      expect([b.budget_inr, b.kpi_target, b.thresholds.scale, b.thresholds.change, b.thresholds.stop]).toEqual([null, null, null, null, null]);
      for (const text of [b.hypothesis, b.holdout, b.expected_lift, b.notes]) expect(text.replace('Part 1', '')).not.toMatch(/\d/); // wording only, no numbers
    }
    expect(normalizeWorkspace({ ...w, bets: undefined }).bets).toHaveLength(2); // older saves get the placeholders
  });

  it.each([['2025', ds25, '2025-03-15', '2025-04-20'], ['2026 generated', ds26, d26[1], d26[3]]] as const)('every catalog KPI computes from the engine (%s)', (_n, ds, pre, end) => {
    const s = snapshot(ds, end), sp = snapshot(ds, pre);
    const c = s.campaigns.filter(x => x.spend > 0).slice(0, 2);
    const ids = c.map(x => x.campaign_id);
    const sum = (f: (x: (typeof c)[number]) => number) => c.reduce((a, x) => a + f(x), 0);
    expect(betKpiValue(s, { kpi: 'show_up_rate', campaign_ids: ids }).value).toBeCloseTo(sum(x => x.funnel.reachedGate) / sum(x => x.funnel.confirmed), 12);
    expect(betKpiValue(s, { kpi: 'cost_per_visitor', campaign_ids: ids }).value).toBeCloseTo(sum(x => x.spend) / sum(x => x.visitors), 9);
    expect(betKpiValue(s, { kpi: 'visitors', campaign_ids: [] }).value).toBe(s.campaigns.reduce((a, x) => a + x.visitors, 0));
    expect(betKpiValue(sp, { kpi: 'show_up_rate', campaign_ids: ids }).value).toBeNull(); // not observable before the event
    for (const k of BET_KPIS) expect(() => betKpiValue(s, { kpi: k.key, campaign_ids: [] })).not.toThrow();
    const gone = betKpiValue(s, { kpi: 'visitors', campaign_ids: ['NOT-A-CAMPAIGN'] });
    expect(gone.value).toBeNull();
    expect(gone.missing).toEqual(['NOT-A-CAMPAIGN']);
  });

  it('suggested status follows the thresholds and the KPI direction', () => {
    const up = { kpi: 'show_up_rate' as const, thresholds: { scale: 0.8, change: 0.6, stop: 0.4 } };
    expect(suggestBetStatus(0.85, up).suggestion).toBe('scale');
    expect(suggestBetStatus(0.7, up).suggestion).toBe('keep running');
    expect(suggestBetStatus(0.5, up).suggestion).toBe('change');
    expect(suggestBetStatus(0.4, up).suggestion).toBe('stop');
    const down = { kpi: 'cost_per_visitor' as const, thresholds: { scale: 100, change: 200, stop: 300 } };
    expect(suggestBetStatus(90, down).suggestion).toBe('scale');
    expect(suggestBetStatus(250, down).suggestion).toBe('change');
    expect(suggestBetStatus(320, down).suggestion).toBe('stop');
    expect(suggestBetStatus(null, down).suggestion).toBe('not measurable yet');
    expect(suggestBetStatus(1, { kpi: 'visitors', thresholds: { scale: null, change: null, stop: null } }).suggestion).toBe('no thresholds set');
  });

  it('validation', () => {
    const b: Bet = { ...seedBets()[0], name: ' ', budget_inr: -5 };
    expect(validateBet(b).join()).toMatch(/needs a name.*cannot be negative|cannot be negative.*needs a name/);
  });
});
