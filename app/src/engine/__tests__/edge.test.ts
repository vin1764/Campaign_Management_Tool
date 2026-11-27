// Edge cases + one regression test per bug fixed while making the engine data-agnostic.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, eventDays, istDate, ts, type RawTable, type SourcePack } from '../data';
import { DEFAULT_ASSUMPTIONS, withDefaults } from '../config';
import { snapshot } from '../metrics';
import { diagnose, fullSnapshot, leaks, showUpByStatus, signalLifts, simulateReallocation } from '../insights';
import { importAttendeeXlsx } from '../importXlsx';
import { calculate, istHour, runQuery } from '../query';
import { isValidTimestamp, validateSourcePack } from '../validate';
import { addTask, normalizeWorkspace, seedWorkspace, type TaskDraft } from '../workspace';
import { clone, fixture, generated, packToXlsx, repoFile, setCell } from './helpers';

// dates of the generated fixture (test-only pins)
const expected = JSON.parse(readFileSync(fixture('generated-2026.expected.json'), 'utf8'));
const dates = Object.entries<any>(expected.as_of).sort(([a], [b]) => a.localeCompare(b));
const PRE = dates.filter(([, e]) => e.phase === 'pre-event').at(-1)![0];
const MID = dates.find(([, e]) => e.phase === 'event-days')![0];
const END = dates.at(-1)![0];
const gen = generated();
const ds = buildDataset(gen);
const src = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const ds25 = buildDataset(src);

describe('edge: as-of before any check-in', () => {
  const s = snapshot(ds, PRE);
  it('pre-event projection, no visitors, no invented show-up or cost per visitor', () => {
    expect(s.phase).toBe('pre-event');
    expect(s.totals.visitors).toBe(0);
    expect(s.totals.visitorsByDay.map(d => d.visitors)).toEqual([0, 0, 0]);
    expect(s.totals.showRate).toBeNull();
    expect(s.totals.cpv).toBeNull();
    expect(s.campaigns.every(c => c.showRate === null && c.cpv === null)).toBe(true);
    expect(s.projection.basis).toBe('projected');
    const A = DEFAULT_ASSUMPTIONS;
    const projRegs = s.totals.registered + s.projection.regPacePerDay * s.projection.daysToEvent;
    // forecast = confirmed × show-up (+ walk-ins); new registrations confirm at the measured registered → confirmed rate
    expect(s.projection.projectedVisitors).toBe(Math.round(projRegs * (s.totals.funnel.confirmed / s.totals.registered) * A.expectedShowRate * (1 + A.walkinShare)));
    expect(s.projection.assumptionsUsed.join(' ')).toMatch(/assumption/);
    expect(diagnose(s).bottleneck.find(b => /show-up/.test(b.stage))!.rate).toBeNull();
  });
  it('projection follows the editable assumption', () => {
    const lo = snapshot(ds, PRE, { ...DEFAULT_ASSUMPTIONS, expectedShowRate: 0.4 });
    expect(lo.projection.projectedVisitors).toBeLessThan(s.projection.projectedVisitors);
    expect(lo.projection.assumptionsUsed.join(' ')).toMatch(/40%/);
  });
  it('signal lifts do not peek at later check-ins (bug: they used all data regardless of date)', () => {
    expect(signalLifts(ds, PRE)).toEqual([]);
    expect(signalLifts(ds).length).toBeGreaterThan(0);
  });
  it('no-show-risk leak is labelled a hypothesis, not evidence', () => {
    const l = leaks(ds, PRE).find(x => x.key === 'no_intent_confirmed')!;
    expect(l.evidence).toBe('hypothesis');
    expect(l.why).toMatch(/can't be measured yet/);
    expect(leaks(ds, PRE).find(x => x.key === 'waitlist_stuck')!.evidence).toBe('hypothesis');
  });
  it('a date before any data at all: zeros, no targets, no crash', () => {
    const s0 = snapshot(ds, '2000-01-01');
    expect([s0.totals.identified, s0.totals.registered, s0.totals.spend, s0.targets]).toEqual([0, 0, 0, null]);
    expect(diagnose(s0).flags.filter(f => f.kind === 'goal gap')).toEqual([]);
  });
});

describe('edge: during a multi-day event', () => {
  it('no-show-risk leak uses lifts measured on check-ins to date and excludes people already admitted', () => {
    const l = leaks(ds, MID).find(x => x.key === 'no_intent_confirmed')!;
    expect(l.evidence).toBe('measured');
    expect(l.why).toContain(`Measured on check-ins to ${MID}`);
    expect(l.count).toBeGreaterThan(0);
    expect(leaks(ds, END).find(x => x.key === 'no_intent_confirmed')).toBeUndefined();
  });
  it('event days come from the Event sheet for any length', () => {
    expect(eventDays(ds.event)).toEqual(expected.as_of[END].event_days);
    expect(eventDays({ event_starts_at: '2026-05-01T09:00:00+05:30', event_ends_at: '2026-05-01T18:00:00+05:30' })).toEqual(['2026-05-01']);
    expect(eventDays({ event_starts_at: 'x', event_ends_at: 'y' })).toEqual([]);
  });
});

describe('edge: campaign with zero spend', () => {
  it('2025 data with one campaign zeroed through the edit log: costs null, not SCALE, simulator refuses to invent a gain', () => {
    const target = ds25.tables.campaigns[ds25.tables.campaigns.length - 1].campaign_id;
    const edits = ds25.tables.daily.filter(d => d.campaign_id === target && d.marketing_spend_inr !== 0)
      .map((d, i) => ({ id: `z${i}`, at: '', by: 'user' as const, table: 'daily' as const, op: 'update' as const, key: d.activity_id, values: { marketing_spend_inr: 0 } }));
    const s = snapshot(buildDataset(src, edits), '2025-04-20');
    const c = s.campaigns.find(x => x.campaign_id === target)!;
    expect(c.spend).toBe(0);
    expect([c.cpl, c.cpr, c.cpv]).toEqual([null, null, null]);
    const d = diagnose(s);
    const rec = d.recommendations.find(r => r.campaign_id === target)!;
    expect(rec.value).toBeNull();
    expect(rec.reasons[0]).toMatch(/cost rules do not apply/);
    expect(d.flags.some(f => f.campaign_id === target && f.kind === 'no spend recorded' && f.severity === 'info')).toBe(true);
    expect(s.blended.campaignsExcluded).toEqual([target]);
    const other = s.campaigns.find(x => x.spend > 0)!.campaign_id;
    // bug: moving money INTO a zero-spend campaign used to report a negative "gain"
    const into = simulateReallocation(s, other, target, 5000);
    expect([into.visitorsGained, into.net]).toEqual([null, null]);
    expect(into.warning).toMatch(/no spend recorded/);
    const from = simulateReallocation(s, target, other, 5000);
    expect(from.amount).toBe(0);
    expect(from.warning).toMatch(/capped/);
  });
});

describe('edge: single target version / no targets', () => {
  const one = clone(gen);
  (one.targets as RawTable).rows = [(gen.targets as RawTable).rows.at(-1)!];
  const d1 = buildDataset(one);
  const eff = istDate(d1.tables.targets[0].effective_at);
  it('in force only from its effective date; no goal flag before it', () => {
    expect(snapshot(d1, END).targetHistory).toHaveLength(1);
    expect(snapshot(d1, END).targets?.target_version).toBe(d1.tables.targets[0].target_version);
    const before = snapshot(d1, dates[0][0]);
    expect(dates[0][0] < eff).toBe(true);
    expect(before.targets).toBeNull();
    expect(before.projection.goalVisitors).toBeNull();
    expect(diagnose(before).flags.some(f => f.kind === 'goal gap' || f.kind === 'budget pacing')).toBe(false);
  });
  it('zero target rows is a warning, and goals are simply unavailable', () => {
    const none = clone(gen); (none.targets as RawTable).rows = [];
    expect(validateSourcePack(none).errors).toEqual([]);
    expect(validateSourcePack(none).warnings.map(w => w.message).join()).toMatch(/Targets" has no rows/);
    expect(snapshot(buildDataset(none), END).targets).toBeNull();
  });
});

describe('edge: empty optional sheet', () => {
  const check = (buf: Uint8Array, msg: RegExp) => {
    const r = importAttendeeXlsx(buf);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings.map(w => w.message).join('\n')).toMatch(msg);
    const d = buildDataset(r.pack);
    const s = snapshot(d, END);
    expect(d.tables.interactions).toEqual([]);
    expect(s.totals.visitors).toBe(expected.as_of[END].visitors); // core funnel unaffected
    expect(s.campaigns.every(c => c.emailOpenRate === null && c.emailClickRate === null)).toBe(true);
    expect(leaks(d, END).find(l => l.key === 'form_abandon')!.count).toBe(0);
    expect(signalLifts(d, END)).toEqual([]);
    const ni = leaks(d, MID).find(l => l.key === 'no_intent_confirmed')!;
    expect(ni.why).toMatch(/No pre-event engagement records exist/); // bug: said "no verified admissions" here
  };
  it('engagement sheet with a header and no rows', () => check(packToXlsx(gen, { headerOnly: ['Interest and Engagement'] }), /"Interest and Engagement" has no rows/));
  it('engagement sheet absent entirely', () => check(packToXlsx(gen, { omit: ['Interest and Engagement'] }), /Optional sheet "Interest and Engagement" is missing/));
});

describe('regressions for bugs fixed in step 0', () => {
  it('ts(): negative offsets and Z are respected; naive timestamps are IST', () => {
    expect(ts('2026-01-01T00:00:00-05:00')).toBe(Date.parse('2026-01-01T05:00:00Z'));
    expect(ts('2026-01-01T00:00:00Z')).toBe(Date.parse('2026-01-01T00:00:00Z'));
    expect(ts('2026-01-01T05:30:00')).toBe(Date.parse('2026-01-01T00:00:00Z'));
  });
  it('istDate() on garbage returns "" instead of throwing', () => {
    expect(istDate('not a date')).toBe('');
    expect(istDate(null)).toBe('');
  });
  it('check-in hour is computed in IST, not sliced from the string', () => {
    expect(istHour('2026-02-27T04:30:00Z')).toBe(10);
    expect(istHour('2026-02-27T10:15:00+05:30')).toBe(10);
    expect(istHour('nope')).toBeNull();
  });
  it('the copilot query layer exposes that IST hour on check-ins', () => {
    const ins = { event_id: 'CHK-UTC', person_id: ds25.tables.people[0].person_id, result: 'admitted', verification: 'verified', occurred_at: '2025-04-12T04:30:00Z' };
    const d = buildDataset(src, [{ id: 'u1', at: '', by: 'user', table: 'checkins', op: 'insert', values: ins }]);
    const q: any = runQuery(d, { table: 'checkins', mode: 'rows', filters: [{ field: 'event_id', op: 'eq', value: 'CHK-UTC' }] });
    expect(q.rows[0].hour).toBe(10);
  });
  it('timestamp validation rejects impossible calendar dates that Date.parse rolls over', () => {
    expect(Number.isFinite(Date.parse('2026-02-30T10:00:00+05:30'))).toBe(true); // the trap
    expect(isValidTimestamp('2026-02-30T10:00:00+05:30')).toBe(false);
    expect(isValidTimestamp('2026-02-28T10:00:00+05:30')).toBe(true);
    expect(isValidTimestamp('2026-02-28 25:00')).toBe(false);
  });
  it('a person with two registrations is attributed by the earliest one, whatever the row order', () => {
    const p = clone(gen); const r = p.registrations as RawTable; const c = (n: string) => r.columns.indexOf(n);
    const first = r.rows.find(x => p.people.rows.some((pp: unknown[]) => pp[p.people.columns.indexOf('person_id')] === x[c('person_id')]
      && pp[p.people.columns.indexOf('person_type')] === 'external'))!;
    const other = (p.campaigns as RawTable).rows.map(x => x[(p.campaigns as RawTable).columns.indexOf('campaign_id')]).find(id => id !== first[c('campaign_id')]);
    const later = [...first]; later[c('registration_id')] = 'RG-LATER'; later[c('campaign_id')] = other;
    later[c('registered_at')] = new Date(ts(first[c('registered_at')]) + 3600e3).toISOString();
    r.rows.unshift(later); // later registration placed FIRST in the sheet
    const s = snapshot(buildDataset(p), END);
    expect(s.totals.registered).toBe(expected.as_of[END].registrations);
    const pc = expected.as_of[END].per_campaign;
    for (const cm of s.campaigns) expect(cm.registered).toBe(pc[cm.campaign_id].registered);
  });
  it('admitted-but-unverified scans count as gate failures, never as visitors', () => {
    const l = leaks(ds, END).find(x => x.key === 'gate_failure')!;
    expect(l.sample.some(x => x.detail.startsWith('admitted/unverified'))).toBe(true);
  });
  it('simulator uses the assumptions it is given, not the defaults (pre-event basis)', () => {
    const s = snapshot(ds, PRE);
    const [a, b] = s.campaigns.filter(c => c.spend > 0);
    const base = simulateReallocation(s, a.campaign_id, b.campaign_id, 2000);
    const alt = simulateReallocation(s, a.campaign_id, b.campaign_id, 2000, { ...DEFAULT_ASSUMPTIONS, expectedShowRate: 0.3 });
    expect(alt.explanation[0]).toMatch(/30% assumed show-up/);
    expect(Math.abs(alt.visitorsGained!)).toBeLessThanOrEqual(Math.abs(base.visitorsGained!));
    const e = simulateReallocation(s, a.campaign_id, b.campaign_id, 2000, { ...DEFAULT_ASSUMPTIONS, elasticity: { default: 2, byChannel: {}, byChannelSource: 'test' } });
    expect(e.explanation[2]).toMatch(/default e = 2/);
  });
  it('show-up flag wording is computed (deck definition: confirmed who reached the gate)', () => {
    const s = snapshot(ds25, '2025-04-20');
    const f = diagnose(s).flags.filter(x => x.kind === 'show-up bottleneck');
    expect(f.length).toBeGreaterThan(0);
    for (const x of f) {
      const c = s.campaigns.find(cm => cm.campaign_id === x.campaign_id)!;
      expect(x.message).toContain(`${((1 - c.showRate!) * 100).toFixed(0)}% of its confirmed people never reached the gate`);
      expect(c.showRate).toBe(c.funnel.reachedGate / c.funnel.confirmed);
    }
  });
  it('status leaks quote show-up measured on this data', () => {
    const o = showUpByStatus(ds25, '2025-04-20');
    const l = leaks(ds25, '2025-04-20').find(x => x.key === 'interested_stale')!;
    expect(l.why).toContain(`${o.byStatus.interested.attended} of ${o.byStatus.interested.registrations} interested registrations attended`);
  });
  it('signal verdict needs enough people on BOTH sides', () => {
    for (const l of signalLifts(ds, END))
      if (Math.min(l.withSignal.n, l.without.n) === 0) expect(l.verdict).toBe('not testable');
      else if (Math.min(l.withSignal.n, l.without.n) < DEFAULT_ASSUMPTIONS.signalMinPeople) expect(l.verdict).toMatch(/too few|insufficient/);
  });
  it('workspace seed tasks are derived from the active data (no 2025 tasks on 2026 data)', () => {
    expect(seedWorkspace().tasks).toEqual([]);
    const w = seedWorkspace(ds, MID);
    expect(w.tasks.length).toBeGreaterThan(0);
    const owners = new Set(ds.tables.campaigns.map(c => c.owner_name).concat('Growth lead'));
    for (const t of w.tasks) {
      expect(owners.has(t.owner)).toBe(true); expect(t.due! <= snapshot(ds, MID).eventDays[0]).toBe(true);
      expect(t.created_by).toBe('seed'); expect(t.label).toBe('Sample'); // never 'ai'
    }
    expect(w.activity[0].by).toBe('seed');
    expect(w.activity[0].text).toContain(String(ds.event.event_name));
  });
  it('withDefaults fills assumptions saved by an older version', () => {
    const a = withDefaults({ expectedShowRate: 0.5 } as any);
    expect(a.expectedShowRate).toBe(0.5);
    expect(a.thresholds).toEqual(DEFAULT_ASSUMPTIONS.thresholds);
    expect(a.elasticity.default).toBe(DEFAULT_ASSUMPTIONS.elasticity.default);
  });
});

describe('tasks: only user-confirmed copilot tasks may be created_by "ai"', () => {
  const draft: TaskDraft = { title: 'Call partner colleges', description: '', campaign_id: null, owner: 'Growth lead', due: null, status: 'todo', priority: 'P1' };
  it('a copilot task without confirmation is refused', () => {
    expect(() => addTask(seedWorkspace(), draft, { by: 'ai' } as any)).toThrow(/after the user confirms/);
    expect(() => addTask(seedWorkspace(), draft, { by: 'ai', confirmedByUser: false } as any)).toThrow();
  });
  it('a confirmed copilot task is created_by "ai" with an activity entry; a manual one is "user"', () => {
    const w = addTask(seedWorkspace(), draft, { by: 'ai', confirmedByUser: true });
    expect(w.tasks.at(-1)).toMatchObject({ created_by: 'ai', title: draft.title });
    expect(w.tasks.at(-1)!.label).toBeUndefined();
    expect(w.activity.at(-1)).toMatchObject({ by: 'ai' });
    expect(addTask(w, draft, { by: 'user' }).tasks.at(-1)!.created_by).toBe('user');
  });
  it('old saves with simulated seed tasks are re-labelled as Sample / seed', () => {
    const old: any = { ...seedWorkspace(), tasks: [{ ...draft, id: 'x', created_by: 'user', created_at: '', simulated: true }] };
    expect(normalizeWorkspace(old).tasks[0]).toMatchObject({ created_by: 'seed', label: 'Sample' });
  });
});

describe('division audit: empty / zero cases never produce NaN, Infinity or an invented 0', () => {
  /** every number anywhere in the engine output must be finite (null is the honest "not available") */
  const nonFinite = (x: unknown, path = ''): string[] => {
    if (typeof x === 'number') return Number.isFinite(x) ? [] : [`${path}=${x}`];
    if (Array.isArray(x)) return x.flatMap((v, i) => nonFinite(v, `${path}[${i}]`));
    if (x && typeof x === 'object') return Object.entries(x).flatMap(([k, v]) => nonFinite(v, `${path}.${k}`));
    return [];
  };
  const everything = (p: SourcePack, d: string) => {
    const dd = buildDataset(p);
    const f = fullSnapshot(dd, d);
    const [a, b] = f.s.campaigns;
    return { f, lifts: signalLifts(dd, d), sim: a && b ? simulateReallocation(f.s, a.campaign_id, b.campaign_id, 1000) : null, seed: seedWorkspace(dd, d) };
  };
  const empty = (p: SourcePack, ...keys: string[]) => { for (const k of keys) (p[k] as RawTable).rows = []; return p; };
  const cases: [string, () => SourcePack][] = [
    ['zero registrations', () => empty(clone(gen), 'registrations', 'regHistory')],
    ['zero identified people (and so nobody registered or visited)', () => empty(clone(gen), 'people', 'registrations', 'regHistory', 'checkins', 'interactions')],
    ['no targets', () => empty(clone(gen), 'targets')],
    ['no spend anywhere', () => { const p = clone(gen); const j = p.daily.columns.indexOf('marketing_spend_inr'); p.daily.rows.forEach((r: unknown[]) => { r[j] = 0; }); return p; }],
    ['no marketing rows at all', () => empty(clone(gen), 'daily')],
    ['zero budget', () => { const p = clone(gen); const j = p.targets.columns.indexOf('marketing_budget_inr'); p.targets.rows.forEach((r: unknown[]) => { r[j] = 0; }); return p; }],
  ];
  it.each(cases)('%s', (_n, make) => {
    for (const d of [PRE, MID, END]) expect(nonFinite(everything(make(), d), d)).toEqual([]);
  });
  it('zero registrations: rates and costs are null, not 0', () => {
    const s = everything(empty(clone(gen), 'registrations', 'regHistory'), END).f.s;
    expect([s.totals.registered, s.totals.showRate, s.totals.cpr, s.blended.cpr]).toEqual([0, null, null, null]);
    expect(s.campaigns.every(c => c.showRate === null && c.cpr === null && c.confirmedRate === null)).toBe(true);
  });
  it('no spend anywhere: every cost and the blended benchmark are null; nothing is SCALEd on cost', () => {
    const { f } = everything(cases[3][1](), END);
    expect([f.s.totals.cpl, f.s.totals.cpr, f.s.totals.cpv, f.s.blended.cpv]).toEqual([null, null, null, null]);
    expect(f.d.recommendations.every(r => r.value === null && /cost rules do not apply|No spend and no registrations/.test(r.reasons[0]))).toBe(true);
  });
  it('zero budget with spend is flagged (it used to be skipped silently)', () => {
    const { f } = everything(cases[5][1](), END);
    expect(f.s.totals.budget).toBe(0);
    expect(f.d.flags.some(x => x.kind === 'budget pacing' && /zero approved budget/.test(x.message))).toBe(true);
  });
  it('no targets: no goal, budget or pace numbers are invented', () => {
    const s = everything(cases[2][1](), PRE).f.s;
    expect([s.targets, s.totals.budget, s.projection.goalVisitors, s.projection.requiredRegPacePerDay]).toEqual([null, null, null, null]);
  });
  it('net vendor credits (negative campaign spend) give null costs and no negative spend share', () => {
    const p = clone(gen);
    const cid = p.campaigns.rows[0][p.campaigns.columns.indexOf('campaign_id')];
    p.daily.rows.forEach((r: unknown[], i: number) => { if (r[p.daily.columns.indexOf('campaign_id')] === cid) setCell(p, 'daily', i, 'marketing_spend_inr', -100); });
    const c = snapshot(buildDataset(p), END).campaigns.find(x => x.campaign_id === cid)!;
    expect(c.spend).toBeLessThan(0);
    expect([c.cpl, c.cpr, c.cpv, c.spendShare]).toEqual([null, null, null, null]);
  });
  it('calculator refuses division by zero instead of returning Infinity', () => {
    expect(calculate('274000 / 0')).toEqual({ error: 'Could not evaluate: division by zero' });
    expect('error' in calculate('2^9999')).toBe(true);
  });
});
