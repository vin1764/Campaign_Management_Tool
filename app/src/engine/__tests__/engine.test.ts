// Pins the engine to numbers verified twice in pandas/openpyxl (see case workbook §6).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../data';
import { snapshot } from '../metrics';
import { leaks, signalLifts, diagnose, simulateReallocation } from '../insights';
import { runQuery, calculate } from '../query';

const src = JSON.parse(readFileSync(new URL('../../../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;
const ds = buildDataset(src);
const END = '2025-04-20';

describe('cleaning', () => {
  it('removes import-copy duplicates by stable id', () => {
    expect(ds.duplicatesRemoved.daily).toBe(2);
    expect(ds.duplicatesRemoved.regHistory).toBe(4);
    expect(ds.duplicatesRemoved.checkins).toBe(20);
    expect(ds.tables.checkins.length).toBe(3370);
  });
});

describe('end-of-history snapshot', () => {
  const s = snapshot(ds, END);
  it('headline totals', () => {
    expect(s.phase).toBe('post-event');
    expect(s.totals.identified).toBe(3625);
    expect(s.totals.registered).toBe(2800);
    expect(s.totals.confirmed).toBe(2500);
    expect(s.totals.cancelled).toBe(183);
    expect(s.totals.waitlisted).toBe(88);
    expect(s.totals.interested).toBe(29);
    expect(s.totals.visitors).toBe(2050);
    expect(s.totals.registeredVisitors).toBe(1925);
    expect(s.totals.walkinVisitors).toBe(125);
    expect(s.totals.spend).toBe(274000);
    expect(s.totals.visitorsByDay.map(d => d.visitors)).toEqual([1430, 1345]);
    expect(s.totals.visitorsMultiDay).toBe(725);
    expect(s.targets?.unique_external_visitors_goal).toBe(2200);
    expect(s.targets?.marketing_budget_inr).toBe(300000);
  });
  it('per-campaign funnel', () => {
    const by = Object.fromEntries(s.campaigns.map(c => [c.campaign_name, c]));
    expect(by['Paid Social'].spend).toBe(93000);
    expect(by['Paid Social'].visitors).toBe(340);
    expect(Math.round(by['Paid Social'].cpv!)).toBe(274);
    expect(by['College Partnerships'].visitors).toBe(385);
    expect(Math.round(by['Student Referrals'].cpv!)).toBe(69);
    expect(by['Creator Partners'].registered).toBe(350);
    expect(s.campaigns.reduce((a, c) => a + c.visitors, 0)).toBe(1925);
  });
});

describe('no leakage into earlier snapshots', () => {
  it('pre-event has no visitors and uses targets in force', () => {
    const s = snapshot(ds, '2025-03-15');
    expect(s.phase).toBe('pre-event');
    expect(s.totals.visitors).toBe(0);
    expect(s.totals.registered).toBe(1562);
    expect(s.totals.spend).toBe(189575);
    expect(s.targets?.target_version).toBe('Attendee revised plan');
    expect(snapshot(ds, '2025-03-14').targets?.target_version).toBe('Attendee launch plan');
    expect(s.projection.basis).toBe('projected');
  });
  it('status as of a date ignores later versions', () => {
    const early = snapshot(ds, '2025-02-01');
    const late = snapshot(ds, END);
    expect(early.totals.cancelled).toBeLessThan(late.totals.cancelled);
  });
});

describe('edits flow into analytics', () => {
  it('a spend edit changes totals and cost per visitor', () => {
    const row = ds.tables.daily.find(d => d.campaign_name === 'Paid Social')!;
    const ds2 = buildDataset(src, [{ id: 'e1', at: '', by: 'user', table: 'daily', op: 'update', key: row.activity_id, values: { marketing_spend_inr: row.marketing_spend_inr + 10000 } }]);
    expect(snapshot(ds2, END).totals.spend).toBe(284000);
  });
  it('an inserted admission adds a visitor once, even if duplicated', () => {
    const p = ds.tables.registrations.find(r => !ds.tables.checkins.some(c => c.person_id === r.person_id && c.result === 'admitted'))!;
    const ins = { event_id: 'CHK-NEW', person_id: p.person_id, registration_id: p.registration_id, campaign_id: p.campaign_id, result: 'admitted', verification: 'verified', source: 'manual', occurred_at: '2025-04-13T12:00:00+05:30' };
    const ds2 = buildDataset(src, [1, 2].map(i => ({ id: `e${i}`, at: '', by: 'user' as const, table: 'checkins' as const, op: 'insert' as const, values: ins })));
    expect(snapshot(ds2, END).totals.visitors).toBe(2051);
  });
});

describe('insights', () => {
  it('leaks', () => {
    const l = Object.fromEntries(leaks(ds, END).map(x => [x.key, x.count]));
    expect(l.form_abandon).toBe(275);
    expect(l.waitlist_stuck).toBe(88);
    expect(l.cancelled).toBe(183);
    expect(l.gate_failure).toBe(60);
  });
  it('signal lifts: intent predicts, email does not', () => {
    const s = Object.fromEntries(signalLifts(ds).map(x => [x.signal, x]));
    expect(s['Downloaded brochure'].liftPP!).toBeGreaterThan(10);
    expect(Math.abs(s['Opened nurture email'].liftPP!)).toBeLessThan(3);
  });
  it('decisions post-event: creators FIX (deck show-up 60.3%), referrals SCALE (Paid Social is FIX since the walk-in-free benchmark; pinned in funnel.test)', () => {
    const d = diagnose(snapshot(ds, END));
    const rec = Object.fromEntries(d.recommendations.map(r => [r.campaign_name, r.decision]));
    expect(rec['Creator Partners']).toBe('FIX'); // was STOP at 50% registrants→visitors; show-up (gate ÷ confirmed) is 60.3%, above the 60% floor (DECISIONS #117)
    expect(rec['Student Referrals']).toBe('SCALE');
  });
  it('reallocation simulator is directionally sane', () => {
    const r = simulateReallocation(snapshot(ds, END), 'C03', 'C05', 20000);
    expect(r.net).toBeGreaterThan(0);
  });
});

describe('query + calculator', () => {
  it('counts distinct people per campaign with status filter', () => {
    const q: any = runQuery(ds, { table: 'registrations', filters: [{ field: 'status_as_of', op: 'eq', value: 'cancelled' }, { field: 'person_type', op: 'eq', value: 'external' }], group_by: ['campaign_name'], metrics: [{ agg: 'count_distinct', field: 'person_id' }] });
    expect(q.result.reduce((a: number, r: any) => a + r.count_distinct_person_id, 0)).toBe(183);
  });
  it('rejects unknown fields with the valid list', () => {
    const q: any = runQuery(ds, { table: 'people', filters: [{ field: 'age', op: 'gt', value: 20 }] });
    expect(q.error).toMatch(/Unknown field/);
  });
  it('calculator', () => {
    expect((calculate('274000 / 2050') as any).result).toBeCloseTo(133.658, 2);
    expect((calculate('2 + 3 * (4 - 1)^2') as any).result).toBe(29);
    expect('error' in calculate('alert(1)')).toBe(true);
  });
});
