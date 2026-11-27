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
      check(asOf, 'attend rate', e.attend_rate, T.attendRate);
      check(asOf, 'net spend', e.net_spend, T.spend);
      check(asOf, 'visitors by event day', e.visitors_by_event_day, Object.fromEntries(T.visitorsByDay.map(d => [d.date, d.visitors])));
      check(asOf, 'visitors on 2+ event days', e.visitors_multi_day, T.visitorsMultiDay);
      check(asOf, 'funnel: identified', e.funnel.identified, T.funnel.identified);
      check(asOf, 'funnel: registered', e.funnel.registered, T.funnel.registered);
      check(asOf, 'funnel: confirmed', e.funnel.confirmed, T.funnel.confirmed);
      check(asOf, 'funnel: reached gate (confirmed)', e.funnel.reached_gate, T.funnel.reachedGate);
      check(asOf, 'funnel: admitted (confirmed)', e.funnel.admitted, T.funnel.admitted);
      check(asOf, 'side: attended without confirming', e.side.attended_without_confirming, T.side.attendedWithoutConfirming);
      check(asOf, 'side: attended without registering', e.side.attended_without_registering, T.side.attendedWithoutRegistering);
      check(asOf, 'side: walk-ins', e.side.walk_ins, T.side.walkIns);
      check(asOf, 'identified before the deadline (event opening)', e.by_deadline.identified_before, T.byDeadline.identifiedBefore);
      check(asOf, 'identified after the deadline', e.by_deadline.identified_after, T.byDeadline.identifiedAfter);
      check(asOf, '… of which walk-ins', e.by_deadline.identified_after_walk_ins, T.byDeadline.identifiedAfterWalkIns);
      check(asOf, 'registrations before the deadline', e.by_deadline.registrations_before, T.byDeadline.registeredBefore);
      for (const [cid, pc] of Object.entries<any>(e.per_campaign)) {
        const c = s.campaigns.find(x => x.campaign_id === cid);
        check(asOf, `${cid} identified`, pc.identified, c?.identified);
        check(asOf, `${cid} registered`, pc.registered, c?.registered);
        check(asOf, `${cid} confirmed`, pc.confirmed, c?.confirmed);
        check(asOf, `${cid} reached gate (confirmed)`, pc.reached_gate, c?.funnel.reachedGate);
        check(asOf, `${cid} admitted (confirmed)`, pc.admitted, c?.funnel.admitted);
        check(asOf, `${cid} attended without confirming`, pc.attended_without_confirming, c?.side.attendedWithoutConfirming);
        check(asOf, `${cid} attended without registering`, pc.attended_without_registering, c?.side.attendedWithoutRegistering);
        check(asOf, `${cid} visitors`, pc.visitors, c?.visitors);
        check(asOf, `${cid} registered visitors`, pc.registered_visitors, c?.registeredVisitors);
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
        // whole-token match: generated ids such as "P-02025" are not the year 2025
        expect(new RegExp(`(^|[^0-9A-Za-z])${banned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^0-9A-Za-z])`).test(text), `${banned} @ ${d}`).toBe(false);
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
    expect(r.explanation.join(' ')).toMatch(/\[radio, default assumption\]/);
    const r2 = simulateReallocation(s, 'K-102', 'K-101', 1000);
    expect(r2.explanation.join(' ')).toMatch(/\[paid_social, assumption \(Slide 1\)\]/);
  });

  describe('zero-spend campaign (K-106)', () => {
    const s = snapshot(ds, END);
    const z = s.campaigns.find(c => c.campaign_id === 'K-106')!;
    it('every cost metric is null ("not available"), never 0', () => {
      expect(z.spend).toBe(0);
      expect([z.cpl, z.cpr, z.cpv]).toEqual([null, null, null]);
    });
    it('gets a "no spend recorded" info flag', () => {
      const f = diagnose(s).flags.filter(x => x.campaign_id === 'K-106' && x.kind === 'no spend recorded');
      expect(f).toHaveLength(1);
      expect(f[0].severity).toBe('info');
    });
    it('blended benchmark = spend of campaigns with spend ÷ visitors attributed to them (no K-106, no walk-ins)', () => {
      const paid = s.campaigns.filter(c => c.spend > 0);
      expect(s.blended.campaignsExcluded).toEqual(['K-106']);
      expect(s.blended.cpv).toBeCloseTo(paid.reduce((a, c) => a + c.spend, 0) / paid.reduce((a, c) => a + c.visitors, 0), 9);
      expect(s.blended.cpr).toBeCloseTo(paid.reduce((a, c) => a + c.spend, 0) / paid.reduce((a, c) => a + c.registered, 0), 9);
      expect(s.blended.cpv).not.toBeCloseTo(s.totals.cpv!, 6); // the headline cost per visitor keeps every visitor
      expect(s.totals.visitors).toBe(expected.as_of[END].visitors); // K-106 visitors still count in the funnel totals
    });
    it('decision uses show-up / conversion only — the cost rule can never produce SCALE for it', () => {
      const T = s.assumptions.thresholds;
      const rec = diagnose(s).recommendations.find(r => r.campaign_id === 'K-106')!;
      expect(rec.value).toBeNull();
      expect(rec.reasons[0]).toMatch(/No spend recorded: cost per outcome is not available, so the cost rules do not apply/);
      expect(rec.reasons.join(' ')).not.toMatch(/× blended|cheapest/);
      const nonCostOk = z.showRate! >= T.goodShowRate && z.regRate! >= T.minRegRate;
      const nonCostBad = z.showRate! < T.minShowRate || z.regRate! < T.minRegRate;
      expect(rec.decision).toBe(nonCostBad ? 'FIX' : nonCostOk ? 'SCALE' : 'KEEP');
      // even with cost thresholds that would make anything "cheap", a no-spend campaign is not SCALEd on cost
      const loose = { ...s.assumptions, thresholds: { ...T, scaleCostRatio: 1e9, goodShowRate: 2, minShowRate: 0, minRegRate: 0 } };
      expect(diagnose(s, loose).recommendations.find(r => r.campaign_id === 'K-106')!.decision).toBe('KEEP');
      // ...but strong show-up and conversion can SCALE it, as effort rather than budget
      const easy = { ...s.assumptions, thresholds: { ...T, goodShowRate: 0, minShowRate: 0, minRegRate: 0 } };
      const r2 = diagnose(s, easy).recommendations.find(r => r.campaign_id === 'K-106')!;
      expect(r2.decision).toBe('SCALE');
      expect(r2.reasons.join(' ')).toMatch(/Invest more effort/);
    });
  });

  it('one campaign per person: re-attributed registrants count under their registration campaign at every stage', () => {
    const s = snapshot(ds, END);
    expect(s.attributionAgreement).toBeLessThan(1); // the generator planted re-attributed registrations
    for (const c of s.campaigns) expect(c.regRate ?? 0).toBeLessThanOrEqual(1);
    expect(s.notes.join(' ')).toMatch(/registration campaign equals the first-touch campaign; \d+ registered people are counted under their registration campaign/);
    // identified-but-unregistered people admitted at the gate are attributed through first touch, not left unattributed
    expect(s.campaigns.reduce((a, c) => a + c.visitors - c.registeredVisitors, 0)).toBeGreaterThan(0);
    expect(s.totals.unattributedVisitors).toBe(s.totals.walkinVisitors);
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
