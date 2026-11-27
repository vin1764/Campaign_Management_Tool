// One campaign per person for the whole funnel => per-campaign stage counts never increase down the funnel.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays, buildDataset, eventDays, istDate, type Dataset, type SourcePack } from '../data';
import { snapshot } from '../metrics';
import { diagnose } from '../insights';
import { generated, repoFile } from './helpers';

const src = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const datasets: [string, Dataset][] = [['2025 source data', buildDataset(src)], ['generated 2026 data', buildDataset(generated())]];

/** weekly dates across the history, every event day, and the last day — derived from each dataset's Event sheet */
function datesOf(ds: Dataset): string[] {
  const a = istDate(ds.event.history_start), b = istDate(ds.event.history_end);
  const out = new Set<string>([...eventDays(ds.event), b]);
  for (let d = a; d <= b; d = addDays(d, 7)) out.add(d);
  return [...out].sort();
}

const STAGES = ['identified', 'registered', 'confirmed', 'reachedGate', 'admitted'] as const;
const nestedBroken = (where: string, f: Record<(typeof STAGES)[number], number>) =>
  STAGES.slice(1).flatMap((k, i) => (f[k] > f[STAGES[i]] ? [`${where}: ${STAGES[i]} ${f[STAGES[i]]} < ${k} ${f[k]}`] : []));

describe.each(datasets)('funnel invariant: %s', (_name, ds) => {
  it('nested for every campaign, the totals, and every date: identified ≥ registered ≥ confirmed ≥ reached gate ≥ admitted', () => {
    const broken: string[] = [];
    for (const d of datesOf(ds)) {
      const s = snapshot(ds, d);
      broken.push(...nestedBroken(`${d} total`, s.totals.funnel));
      for (const c of s.campaigns) broken.push(...nestedBroken(`${d} ${c.campaign_id}`, c.funnel));
    }
    expect(broken).toEqual([]);
  });

  it('nested funnel admitted + attended without confirming + attended without registering + walk-ins = total verified visitors', () => {
    for (const d of datesOf(ds)) {
      const { funnel, side, visitors } = snapshot(ds, d).totals;
      expect(funnel.admitted + side.attendedWithoutConfirming + side.attendedWithoutRegistering + side.walkIns, d).toBe(visitors);
    }
  });

  it('per campaign: funnel admitted + its side buckets = its verified visitors', () => {
    for (const d of datesOf(ds)) for (const c of snapshot(ds, d).campaigns)
      expect(c.funnel.admitted + c.side.attendedWithoutConfirming + c.side.attendedWithoutRegistering, `${d} ${c.campaign_id}`).toBe(c.visitors);
  });

  it('campaign stages plus the unattributed bucket add up to the totals', () => {
    for (const d of datesOf(ds)) {
      const s = snapshot(ds, d);
      const sum = (f: (c: (typeof s.campaigns)[number]) => number) => s.campaigns.reduce((a, c) => a + f(c), 0);
      expect(sum(c => c.identified), d).toBe(s.totals.identifiedAttributed);
      expect(sum(c => c.visitors) + s.totals.unattributedVisitors, d).toBe(s.totals.visitors);
      expect(sum(c => c.registered), d).toBe(s.totals.funnel.registered); // every registration in both datasets names a campaign
      for (const k of ['confirmed', 'reachedGate', 'admitted'] as const) expect(sum(c => c.funnel[k]), `${d} ${k}`).toBe(s.totals.funnel[k]);
    }
  });
});

describe('2025 regression pins after the attribution change (identified → admitted per campaign)', () => {
  const s = snapshot(datasets[0][1], '2025-04-20');
  const by = Object.fromEntries(s.campaigns.map(c => [c.campaign_name, Object.values(c.funnel)]));
  it.each([
    ['Paid Social', [960, 680, 580, 340, 340]],
    ['Creator Partners', [490, 350, 290, 175, 175]],
    ['Campus Ambassadors', [600, 520, 480, 450, 390]],
    ['College Partnerships', [500, 450, 420, 385, 385]],
    ['Student Referrals', [410, 350, 320, 275, 275]],
    ['Community Groups', [250, 200, 185, 165, 165]],
    ['Organic Search', [290, 250, 225, 195, 195]],
  ])('%s', (name, stages) => expect(by[name]).toEqual(stages));
  it('totals', () => {
    expect(s.totals.identifiedAttributed).toBe(3500);
    expect(s.totals.identified).toBe(3625); // all external identities incl. 125 walk-ins identified at the gate
    expect(s.totals.registered).toBe(2800);
    expect(s.totals.visitors).toBe(2050);
    // QA fix: the funnel counts campaign-identified people only (was 3,625 incl. walk-ins → identified→registered 80 %, not 77 %)
    expect(s.totals.funnel).toEqual({ identified: 3500, registered: 2800, confirmed: 2500, reachedGate: 1985, admitted: 1925 });
    expect(s.totals.byDeadline).toMatchObject({ identifiedBefore: 3500, identifiedAfter: 125, identifiedAfterWalkIns: 125, registeredBefore: 2800 });
    expect(s.totals.side).toEqual({ attendedWithoutConfirming: 0, attendedWithoutRegistering: 0, walkIns: 125 });
  });
  it('decisions after the benchmark change (walk-ins excluded from the blended cost)', () => {
    // benchmark: net spend of campaigns with spend > 0 ÷ visitors attributed to them = 274,000 / 1,925
    expect(s.blended.cpv).toBeCloseTo(274000 / 1925, 9);
    expect(Object.fromEntries(diagnose(s).recommendations.map(r => [r.campaign_name, r.decision]))).toEqual({
      'Campus Ambassadors': 'SCALE', // was KEEP at 0.81× of the old ₹133.66 benchmark; now 0.76× of ₹142.34
      'Paid Social': 'FIX',          // was STOP at 2.05×; now 1.92× (< 2.0 stop ratio): show-up 50% and cost 1.9× blended
      'Creator Partners': 'FIX', 'College Partnerships': 'SCALE', // Creators: STOP → FIX with the deck show-up (60.3% ≥ 60% floor)
      'Student Referrals': 'SCALE', 'Organic Search': 'SCALE', 'Community Groups': 'SCALE',
    });
    expect(s.blended.campaignsExcluded).toEqual([]);
  });
});
