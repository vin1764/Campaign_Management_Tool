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

const STAGES = ['identified', 'registered', 'confirmed', 'reachedGate', 'visitors'] as const;

describe.each(datasets)('funnel invariant: %s', (_name, ds) => {
  it('for every campaign and date: identified ≥ registered ≥ confirmed ≥ reached gate ≥ visitors', () => {
    const broken: string[] = [];
    for (const d of datesOf(ds)) {
      for (const c of snapshot(ds, d).campaigns) {
        const v = STAGES.map(k => c[k]);
        for (let i = 1; i < v.length; i++) if (v[i] > v[i - 1]) broken.push(`${d} ${c.campaign_id}: ${STAGES[i - 1]} ${v[i - 1]} < ${STAGES[i]} ${v[i]}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('campaign stages plus the unattributed bucket add up to the totals', () => {
    for (const d of datesOf(ds)) {
      const s = snapshot(ds, d);
      const sum = (k: 'identified' | 'registered' | 'visitors') => s.campaigns.reduce((a, c) => a + c[k], 0);
      expect(sum('identified'), d).toBe(s.totals.identifiedAttributed);
      expect(sum('visitors') + s.totals.unattributedVisitors, d).toBe(s.totals.visitors);
      expect(sum('registered'), d).toBe(s.totals.registered); // every registration in both datasets names a campaign
    }
  });
});

describe('2025 regression pins after the attribution change (identified → admitted per campaign)', () => {
  const s = snapshot(datasets[0][1], '2025-04-20');
  const by = Object.fromEntries(s.campaigns.map(c => [c.campaign_name, [c.identified, c.registered, c.confirmed, c.reachedGate, c.visitors]]));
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
    expect(s.totals.identified).toBe(3625); // + 125 walk-ins identified at the gate (unattributed)
    expect(s.totals.registered).toBe(2800);
    expect(s.totals.visitors).toBe(2050);
  });
  it('decisions unchanged by the attribution / zero-spend changes (end of history)', () => {
    expect(Object.fromEntries(diagnose(s).recommendations.map(r => [r.campaign_name, r.decision]))).toEqual({
      'Campus Ambassadors': 'KEEP', 'Paid Social': 'STOP', 'Creator Partners': 'STOP', 'College Partnerships': 'SCALE',
      'Student Referrals': 'SCALE', 'Organic Search': 'SCALE', 'Community Groups': 'SCALE',
    });
    expect(s.blended.campaignsExcluded).toEqual([]); // every 2025 campaign has spend, so the benchmark is the old one
  });
});
