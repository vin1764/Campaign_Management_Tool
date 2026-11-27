// "Problems to act on": leaks + flags merged into one ranked list (presentation only), on every dataset.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../../engine/data';
import { bottleneckStrip } from '../../engine/diagnosis';
import { diagnose, leaks } from '../../engine/insights';
import { snapshot } from '../../engine/metrics';
import { generated, repoFile } from '../../engine/__tests__/helpers';
import { problems } from '../problems';

const ds25 = buildDataset(JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack);
const run = (ds: ReturnType<typeof buildDataset>, d: string) => {
  const s = snapshot(ds, d), dg = diagnose(s), strip = bottleneckStrip(s), lk = leaks(ds, d, s.assumptions);
  return { s, dg, strip, lk, p: problems(s, strip, lk, dg.flags, 'Growth lead') };
};

describe('2025 (latest): merged and ranked', () => {
  const { p, dg, strip } = run(ds25, '2025-04-20');
  it('the show-up flag of Paid Social (58.6% < 60%) and the no-show leak are ONE problem, ranked first', () => {
    expect(p[0].title).toBe('515 confirmed people didn\'t come');
    expect(p[0].where).toBe('Most in Paid Social (240) and Creator Partners (115)');
    expect(p[0].severity).toBe('high');
    expect(p[0].flags.map(f => f.kind)).toEqual(['show-up bottleneck']); // Creators (60.3%) is above the floor with the deck definition
    expect(Math.round(p[0].couldGain!)).toBe(348);
    expect(p.filter(x => x.flags.some(f => f.kind === 'show-up bottleneck'))).toHaveLength(1);
  });
  it('cost flags merge into one problem; the goal gap stays out (it is the verdict); every flag is used once', () => {
    expect(p.find(x => x.key === 'flag:inefficient spend')?.title).toBe('2 campaigns cost far more per visitor');
    expect(p.some(x => x.flags.some(f => f.kind === 'goal gap'))).toBe(false);
    const used = p.flatMap(x => x.flags);
    expect(used.length).toBe(dg.flags.filter(f => f.kind !== 'goal gap').length);
  });
  it('a step\'s Could gain is shared by its problems, never more than the step', () => {
    for (const b of strip) {
      const share = p.filter(x => x.step === `${b.from} → ${b.to}` && x.leak).reduce((a, x) => a + (x.couldGain ?? 0), 0);
      if (b.recoverable != null) expect(share).toBeLessThanOrEqual(b.recoverable + 1e-6);
    }
  });
  it('ranked like the funnel: the biggest-win step first, then high-severity cost, then the other steps by Could gain', () => {
    expect(p.slice(0, 3).map(x => x.key)).toEqual(['leak:confirmed_no_show', 'flag:inefficient spend', 'leak:form_abandon']);
    const gain = (x: typeof p[number]) => strip.find(b => `${b.from} → ${b.to}` === x.step)?.recoverable ?? -1;
    const steps = p.slice(2).filter(x => x.step);
    for (let i = 1; i < steps.length; i++) expect(gain(steps[i - 1])).toBeGreaterThanOrEqual(gain(steps[i]));
  });
});

describe('2026 (latest): the list follows the verdict', () => {
  it('the biggest-win step (registration) comes first, with a red dot', () => {
    const { p, strip } = run(buildDataset(generated()), '2026-03-10');
    const top = strip.find(b => b.top)!;
    expect(p[0].step).toBe(`${top.from} → ${top.to}`);
    expect(p[0].severity).toBe('high');
  });
});

describe.each([['2025', () => ds25], ['2026 generated', () => buildDataset(generated())]] as const)('any data (%s)', (_n, get) => {
  const ds = get();
  it.each(['history_start', 'event_starts_at', 'history_end'].map(k => String(ds.event[k]).slice(0, 10)))('as of %s: plain titles ≤ 60 chars, one muted line, no NaN / undefined, task drafts complete', d => {
    const { p } = run(ds, d);
    expect(new Set(p.map(x => x.key)).size).toBe(p.length);
    for (const x of p) {
      expect(x.title.length, x.title).toBeLessThanOrEqual(60);
      expect(`${x.title} ${x.where}`).not.toMatch(/NaN|undefined|null|Infinity/);
      expect(x.draft.title.length).toBeGreaterThan(0);
      expect(x.draft.title.length).toBeLessThanOrEqual(60);
      if (x.couldGain != null) expect(Number.isFinite(x.couldGain)).toBe(true);
    }
  });
});
