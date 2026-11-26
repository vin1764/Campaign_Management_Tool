// Adaptability proof: the TS engine, run on a DIFFERENT generated workbook (verification/generate_dataset.py),
// must match an independent pandas implementation (verification/reference_calc.py) on every metric.
// Regenerate fixtures:  python verification/generate_dataset.py --out app/src/engine/__tests__/fixtures/generated-2026.xlsx
//                       python verification/reference_calc.py app/src/engine/__tests__/fixtures/generated-2026.xlsx --out app/src/engine/__tests__/fixtures/generated-2026.expected.json
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset } from '../data';
import { snapshot } from '../metrics';
import { diagnose, elasticityTable, fullSnapshot, leaks, signalLifts, simulateReallocation } from '../insights';
import { SHEETS } from '../schema';
import { seedWorkspace } from '../workspace';
import { allText, fixture, generated } from './helpers';

const expected = JSON.parse(readFileSync(fixture('generated-2026.expected.json'), 'utf8'));
const ds = buildDataset(generated());

type Row = { asOf: string; metric: string; python: unknown; ts: unknown; match: boolean };
const rows: Row[] = [];
const same = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)) : JSON.stringify(a) === JSON.stringify(b);
const check = (asOf: string, metric: string, python: unknown, tsv: unknown) => {
  rows.push({ asOf, metric, python, ts: tsv, match: same(python, tsv) });
};

describe('generated 2026 dataset: TS engine == independent Python reference', () => {
  it('import-copy duplicates removed per sheet', () => {
    for (const s of SHEETS) if (s.pk) check('-', `duplicates removed: ${s.sheet}`, expected.duplicates_removed[s.sheet], ds.duplicatesRemoved[s.key as keyof typeof ds.duplicatesRemoved]);
    expect(rows.filter(r => !r.match)).toEqual([]);
  });

  for (const [asOf, e] of Object.entries<any>(expected.as_of)) {
    it(`every metric as of ${asOf} (${e.phase})`, () => {
      const s = snapshot(ds, asOf);
      const T = s.totals;
      check(asOf, 'phase', e.phase, s.phase);
      check(asOf, 'event days', e.event_days, s.eventDays);
      check(asOf, 'target version in force', e.target_version, s.targets?.target_version ?? null);
      check(asOf, 'identified external people', e.identified_external, T.identified);
      check(asOf, 'registrations', e.registrations, T.registered);
      for (const st of ['interested', 'confirmed', 'cancelled', 'waitlisted'] as const) check(asOf, `status: ${st}`, e.status_counts[st], T[st]);
      check(asOf, 'verified visitors (incl. walk-ins)', e.visitors, T.visitors);
      check(asOf, 'registered visitors', e.registered_visitors, T.registeredVisitors);
      check(asOf, 'walk-in visitors', e.walkin_visitors, T.walkinVisitors);
      check(asOf, 'show-up rate', e.show_up_rate, T.showRate);
      check(asOf, 'net spend', e.net_spend, T.spend);
      check(asOf, 'visitors by event day', e.visitors_by_event_day, Object.fromEntries(T.visitorsByDay.map(d => [d.date, d.visitors])));
      check(asOf, 'visitors on 2+ event days', e.visitors_multi_day, T.visitorsMultiDay);
      for (const [cid, pc] of Object.entries<any>(e.per_campaign)) {
        const c = s.campaigns.find(x => x.campaign_id === cid);
        check(asOf, `${cid} identified`, pc.identified, c?.identified);
        check(asOf, `${cid} identified→registered (cohort)`, pc.identified_registered, c?.identifiedRegistered);
        check(asOf, `${cid} registered`, pc.registered, c?.registered);
        check(asOf, `${cid} visitors`, pc.visitors, c?.visitors);
        check(asOf, `${cid} spend`, pc.spend, c?.spend);
        check(asOf, `${cid} cost per visitor`, pc.cost_per_visitor, c?.cpv ?? null);
      }
      expect(s.campaigns.map(c => c.campaign_id).sort()).toEqual(Object.keys(e.per_campaign).sort());
      const bad = rows.filter(r => r.asOf === asOf && !r.match);
      expect(bad).toEqual([]);
      if (process.env.COMPARISON_OUT) writeFileSync(process.env.COMPARISON_OUT, JSON.stringify(rows, null, 1));
    });
  }
});

describe('generated 2026 dataset: nothing from 2025 leaks into the analysis', () => {
  const END = Object.keys(expected.as_of).sort().at(-1)!;
  const PRE = Object.entries<any>(expected.as_of).filter(([, e]) => e.phase === 'pre-event').map(([d]) => d).sort().at(-1)!;

  it('three event days, derived from the Event sheet', () => {
    const s = snapshot(ds, END);
    expect(s.eventDays).toHaveLength(3);
    expect(s.totals.visitorsByDay).toHaveLength(3);
    expect(s.targetHistory).toHaveLength(3);
  });

  it('no 2025 dataset strings appear anywhere in engine output', () => {
    for (const d of [PRE, END]) {
      const { s, d: diag, leaks: l } = fullSnapshot(ds, d);
      const text = allText({ s: { ...s, series: [] }, diag, l, lifts: signalLifts(ds, d), ws: seedWorkspace(ds, d).tasks });
      for (const banned of ['2025', 'CampusFest', 'Paid Social', 'Creator Partners', 'Student Referrals', 'College Partnerships',
        'Campus Ambassadors', 'Organic Search', 'Community Groups', 'Meera Iyer', 'Arjun Verma', 'Nisha Rao', 'Dev Malhotra', 'C01', 'C02', 'C03', 'half its', '12–13pp'])
        expect(text, `${banned} @ ${d}`).not.toContain(banned);
    }
  });

  it('simulator: unknown channels use the default elasticity and are listed in the explanation', () => {
    const s = snapshot(ds, END);
    const table = elasticityTable(s);
    expect(table.find(x => x.channel === 'radio')).toMatchObject({ source: 'default', e: s.assumptions.elasticity.default });
    expect(table.find(x => x.channel === 'paid_social')).toMatchObject({ source: 'channel' });
    expect(table.some(x => x.channel === 'creators')).toBe(false); // removed channel: its override is simply unused
    const r = simulateReallocation(s, 'K-107', 'K-101', 10000);
    expect(r.net).not.toBeNull();
    expect(r.explanation.join(' ')).toMatch(/default e = [\d.]+: .*radio/);
    expect(r.explanation.join(' ')).toMatch(/\[radio, default\]/);
  });

  it('zero-spend campaign: cost metrics are null, not ₹0, and it is not called SCALE on cost', () => {
    const s = snapshot(ds, END);
    const z = s.campaigns.find(c => c.campaign_id === 'K-106')!;
    expect(z.spend).toBe(0);
    expect([z.cpl, z.cpr, z.cpv]).toEqual([null, null, null]);
    const rec = diagnose(s).recommendations.find(r => r.campaign_id === 'K-106')!;
    expect(rec.decision).not.toBe('SCALE');
    expect(rec.reasons.join(' ')).toMatch(/No spend recorded/);
  });

  it('re-attributed registrations never push a campaign conversion rate above 100%', () => {
    const s = snapshot(ds, END);
    const k = s.campaigns.find(c => c.campaign_id === 'K-104')!;
    expect(k.registered).toBeGreaterThan(k.identified); // the trap the generator planted
    for (const c of s.campaigns) expect(c.regRate ?? 0).toBeLessThanOrEqual(1);
    expect(s.attributionAgreement).toBeLessThan(1);
    expect(s.notes.join(' ')).toMatch(/matches the person's first-touch campaign for \d+\.\d% of registrations/);
  });

  it('leak explanations are computed from this data', () => {
    const l = Object.fromEntries(leaks(ds, END).map(x => [x.key, x]));
    const st = snapshot(ds, END).totals;
    expect(l.waitlist_stuck.count).toBe(st.waitlisted);
    expect(l.cancelled.count).toBe(st.cancelled);
    expect(l.waitlist_stuck.evidence).toBe('measured');
    expect(l.waitlist_stuck.why).toMatch(new RegExp(`of ${st.waitlisted} waitlisted registrations attended`));
  });
});
