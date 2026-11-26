// Leak "Confirmed but never came (no-show)": confirmed people with no check-in record, once the event has started.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../data';
import { leaks, signalLifts } from '../insights';
import { snapshot } from '../metrics';
import { leaksTitle } from '../../ui/verdicts';
import { TOOLS, type ToolContext } from '../../copilot/tools';
import { seedWorkspace } from '../workspace';
import { fixture, generated, repoFile } from './helpers';

const ds25 = buildDataset(JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack);
const ds26 = buildDataset(generated());
const E26 = JSON.parse(readFileSync(fixture('generated-2026.expected.json'), 'utf8')).as_of as Record<string, { confirmed_no_show: number | null; confirmed_no_show_by_campaign: Record<string, number> | null }>;
const noShow = (ds: ReturnType<typeof buildDataset>, d: string) => leaks(ds, d).find(l => l.key === 'confirmed_no_show');

describe('2026: matches the independent Python reference on every date (count and by campaign)', () => {
  it.each(Object.keys(E26))('%s', d => {
    const e = E26[d], l = noShow(ds26, d);
    if (e.confirmed_no_show == null) { expect(l).toBeUndefined(); return; }
    expect(l!.count).toBe(e.confirmed_no_show);
    const byId: Record<string, number> = {};
    for (const p of l!.people) if (p.campaign_id) byId[p.campaign_id] = (byId[p.campaign_id] ?? 0) + 1;
    expect(byId).toEqual(e.confirmed_no_show_by_campaign);
  });
});

describe.each([['2025', ds25], ['2026 generated', ds26]] as const)('the no-show leak (%s)', (_n, ds) => {
  const start = snapshot(ds, String(ds.event.history_end).slice(0, 10)).eventDays[0];
  const end = String(ds.event.history_end).slice(0, 10);
  it('equals the funnel\'s Confirmed → Reached the gate loss on every event-or-later date; absent before the event', () => {
    const dayBefore = new Date(Date.parse(`${start}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
    expect(noShow(ds, dayBefore)).toBeUndefined();
    for (const d of [start, end]) {
      const F = snapshot(ds, d).totals.funnel;
      expect(noShow(ds, d)!.count).toBe(F.confirmed - F.reachedGate);
      expect(noShow(ds, d)!.stage).toBe('Confirmed → Reached the gate');
    }
  });
  it('its why is computed from the signals that differ between people who came and who didn\'t; it says the reason is not recorded', () => {
    const l = noShow(ds, end)!;
    for (const s of signalLifts(ds, end).filter(x => x.verdict === 'predicts show-up').slice(0, 3)) expect(l.why).toContain(`"${s.signal}"`);
    expect(l.why).toMatch(/not recorded/);
    expect(l.evidence).toBe('measured');
    expect(l.people.length).toBe(l.count);
  });
});

describe('2025: Diagnose is consistent again', () => {
  it('the no-show leak (515) is the largest and the Leaks title names it', () => {
    const l = leaks(ds25, '2025-04-20');
    expect(noShow(ds25, '2025-04-20')!.count).toBe(515);
    expect(leaksTitle(l)).toBe('Confirmed but never came (no-show): the largest leak, 515 people');
    // the other leaks are unchanged by the addition
    expect(l.find(x => x.key === 'form_abandon')!.count).toBe(275);
  });
});

describe('the copilot sees it', () => {
  it('get_leaks includes the no-show leak with its count and by-campaign split (no personal data)', () => {
    const s = snapshot(ds25, '2025-04-20');
    const r = TOOLS.find(t => t.name === 'get_leaks')!.run({ ds: ds25, s, asOf: '2025-04-20', ws: seedWorkspace(), datasetLabel: 'test' } as unknown as ToolContext, {}) as any;
    const l = r.leaks.find((x: any) => x.key === 'confirmed_no_show');
    expect(l.count).toBe(515);
    expect(Object.values(l.by_campaign as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(515);
    expect(JSON.stringify(l)).not.toMatch(/person_name/);
  });
});
