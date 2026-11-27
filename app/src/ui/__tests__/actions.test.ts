// "Do this week": only actionable items, merged across campaigns, all computed.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../../engine/data';
import { bottleneckStrip } from '../../engine/diagnosis';
import { diagnose, leaks } from '../../engine/insights';
import { snapshot } from '../../engine/metrics';
import { generated, repoFile } from '../../engine/__tests__/helpers';
import { weekActions } from '../actions';

const ds25 = buildDataset(JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack);
const run = (ds: ReturnType<typeof buildDataset>, d: string) => { const s = snapshot(ds, d), dg = diagnose(s); return weekActions(s, bottleneckStrip(s), leaks(ds, d), dg.flags, dg.recommendations, 'Growth lead'); };

describe('2025 (latest)', () => {
  it('show-up merged across the flagged campaigns, the largest other leak, the worst-cost campaign; no goal-gap item', () => {
    const a = run(ds25, '2025-04-20');
    expect(a.map(x => x.text)).toEqual(['Send show-up reminders to confirmed people', 'Chase people who never finished registering', 'Cut the cost of Creator Partners']);
    expect(a.map(x => x.detail)).toEqual(['Most in Paid Social (240) and Creator Partners (115)', 'Most in Paid Social (100) and Creator Partners (70)', '₹59,000 spent so far · owner Nisha Rao']);
    expect(a[0].draft.description).toMatch(/Campaigns: Paid Social\./); // only Paid Social is under the 60% show-up floor (58.6%); Creators is 60.3%
    expect(a[0].draft.description).toMatch(/could gain \+348 visitors/);
    expect(a.map(x => x.draft.title)).toEqual(a.map(x => x.text));
  });
});

describe.each([['2025', () => ds25], ['2026 generated', () => buildDataset(generated())]] as const)('any data (%s)', (_n, get) => {
  const ds = get();
  it.each(['history_start', 'event_starts_at', 'history_end'].map(k => String(ds.event[k]).slice(0, 10)))('as of %s: ≤ 3 distinct actions, never a goal-gap / status item, complete drafts', d => {
    const a = run(ds, d);
    expect(a.length).toBeLessThanOrEqual(3);
    expect(new Set(a.map(x => x.key)).size).toBe(a.length);
    for (const x of a) {
      expect(x.text).not.toMatch(/goal|NaN|undefined|null/i);
      expect(x.text.length, x.text).toBeLessThanOrEqual(60);
      expect(x.detail).not.toMatch(/NaN|undefined|null/);
      expect(x.draft.title.length).toBeGreaterThan(0);
      expect(x.draft.owner.length).toBeGreaterThan(0);
      expect(x.draft.due).toMatch(/^\d{4}-\d\d-\d\d$/);
    }
  });
});

describe('Overview: the cost decision is not repeated as an action (the money card shows it)', () => {
  it('cost: false → no cost action, filled with the next leaks', () => {
    const s = snapshot(ds25, '2025-04-20'), dg = diagnose(s);
    const a = weekActions(s, bottleneckStrip(s), leaks(ds25, '2025-04-20'), dg.flags, dg.recommendations, 'Growth lead', { cost: false });
    expect(a.some(x => x.key.startsWith('cost:'))).toBe(false);
    expect(a).toHaveLength(3);
  });
});
