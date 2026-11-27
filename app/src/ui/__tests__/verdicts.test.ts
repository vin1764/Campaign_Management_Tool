// The computed verdict sentences and card titles (presentation layer). 2025 values appear here only as pins.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../../engine/data';
import { bottleneckStrip } from '../../engine/diagnosis';
import { diagnose, leaks, signalLifts } from '../../engine/insights';
import { snapshot } from '../../engine/metrics';
import { targetProgress } from '../../engine/overview';
import { generated, repoFile } from '../../engine/__tests__/helpers';
import { channelsVerdict, diagnoseVerdict, flagsTitle, funnelTitle, leaksTitle, moneyTitle, overviewVerdict, signalsSummary, words } from '../verdicts';

const ds25 = buildDataset(JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack);
const all = (ds: ReturnType<typeof buildDataset>, d: string) => {
  const s = snapshot(ds, d), strip = bottleneckStrip(s), dg = diagnose(s);
  return {
    overview: overviewVerdict(s, targetProgress(s), strip), channels: channelsVerdict(s, dg.recommendations), diagnose: diagnoseVerdict(strip),
    funnel: funnelTitle(strip), money: moneyTitle(s), leaks: leaksTitle(leaks(ds, d)), flags: flagsTitle(dg.flags), signals: signalsSummary(signalLifts(ds, d)),
  };
};

describe('verdicts (2025 pins)', () => {
  it('post-event Overview: the goal result and the biggest fixable leak', () => {
    const v = all(ds25, '2025-04-20');
    // the tiles show 2,050 of 2,200 and the funnel shows the 515 lost: the verdict states the conclusion only
    expect(v.overview).toBe('Missed the visitor goal by 150. Biggest win: get confirmed people to actually come.');
    expect(v.funnel).toBe('Biggest win: get confirmed people to actually come (+348)');
    expect(v.diagnose).toBe('Biggest win: get confirmed people to actually come (+348 visitors).');
    expect(v.channels).toBe('Campaigns: 5 to invest more in, 2 to fix.'); // was 1 fix, 1 stop: Creators STOP → FIX with the deck show-up
    expect(v.signals).toMatch(/predict.* who comes/);
  });
  it('pre-event Overview: on-track/behind from the projection (the projected number sits on the tile, with its marker)', () => {
    const v = all(ds25, '2025-04-11');
    expect(v.overview).toBe('Behind the visitor goal on projection. Biggest win: get more people who gave details to register.');
  });
});

describe.each([['2025', () => ds25], ['2026 generated', () => buildDataset(generated())]] as const)('verdicts read correctly on any data (%s)', (_n, get) => {
  const ds = get();
  const days = ['history_start', 'event_starts_at', 'history_end'].map(k => String(ds.event[k]).slice(0, 10));
  it.each(days)('as of %s: verdicts ≤ 25 words, no NaN / undefined / null', d => {
    const v = all(ds, d);
    for (const [k, text] of Object.entries(v)) {
      expect(text, k).not.toMatch(/NaN|undefined|null|Infinity/);
      if (['overview', 'channels', 'diagnose'].includes(k)) expect(words(text), `${k}: ${text}`).toBeLessThanOrEqual(25);
    }
  });
});

describe('actions card title follows the phase', () => {
  it('after the fest: changes for the next edition; before / during: this week', async () => {
    const { actionsTitle } = await import('../verdicts');
    expect(actionsTitle('post-event', 3)).toBe('Fix for next edition: 3 changes');
    expect(actionsTitle('post-event', 0)).toBe('Nothing to fix for next edition');
    expect(actionsTitle('pre-event', 1)).toBe('Do this week: 1 action');
    expect(actionsTitle('event-days', 2)).toBe('Do this week: 2 actions');
  });
});
