import { LEAK_ACTION } from '../plain';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays, buildDataset, type SourcePack } from '../data';
import { bottleneckStrip, taskDraftFromFlag, taskDraftFromLeak } from '../diagnosis';
import { endOfDayIST, statusEdit } from '../edits';
import { diagnose, leaks } from '../insights';
import { snapshot, statusAsOf } from '../metrics';
import { addTask, seedWorkspace } from '../workspace';
import { fixture, generated, repoFile } from './helpers';

const src = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const ds25 = buildDataset(src);
const ds26 = buildDataset(generated());
const d26 = Object.keys(JSON.parse(readFileSync(fixture('generated-2026.expected.json'), 'utf8')).as_of).sort();
const cases = [{ name: '2025', ds: ds25, pre: '2025-03-15', end: '2025-04-20' }, { name: '2026 generated', ds: ds26, pre: d26[1], end: d26[3] }];

describe.each(cases)('diagnose screen: $name', ({ ds, pre, end }) => {
  it('bottleneck: ranked by recoverable visitors = entering × (best campaign rate − overall rate) × downstream to admitted', () => {
    const s = snapshot(ds, end), F = s.totals.funnel, min = s.assumptions.bottleneckMinPeople;
    const b = bottleneckStrip(s);
    const keys = [['identified', 'registered'], ['registered', 'confirmed'], ['confirmed', 'reachedGate'], ['reachedGate', 'admitted']] as const;
    expect(b).toHaveLength(4);
    b.forEach((x, i) => {
      const [k0, k1] = keys[i];
      const rate = F[k1] / F[k0];
      const elig = s.campaigns.filter(c => c.funnel[k0] >= min);
      const best = Math.max(...elig.map(c => c.funnel[k1] / c.funnel[k0]));
      const down = k1 === 'admitted' ? 1 : F.admitted / F[k1];
      expect(x.rate).toBeCloseTo(rate, 12);
      expect(x.best!.rate).toBeCloseTo(best, 12);
      expect(x.recoverable).toBeCloseTo(F[k0] * Math.max(0, best - rate) * down, 9);
    });
    const top = b.filter(x => x.top);
    expect(top).toHaveLength(1);
    expect(top[0].recoverable).toBe(Math.max(...b.map(x => x.recoverable ?? 0)));
  });

  it('bottleneck before the event: only pre-event steps, downstream flagged as the show-up assumption', () => {
    const b = bottleneckStrip(snapshot(ds, pre));
    expect(b.map(x => x.to)).toEqual(['Registered', 'Confirmed']);
    expect(b.every(x => x.downstreamAssumed)).toBe(true);
  });

  it('a campaign below the minimum-people threshold can never set the best rate', () => {
    const s = snapshot(ds, end);
    const b = bottleneckStrip(snapshot(ds, end, { ...s.assumptions, bottleneckMinPeople: 1e9 }));
    expect(b.every(x => x.best === null && x.recoverable === null && !x.top)).toBe(true);
  });

  it('every leak lists all affected people, grouped by campaign, matching its count', () => {
    for (const l of leaks(ds, end)) {
      expect(l.people).toHaveLength(l.count);
      expect(Object.values(l.byCampaign).reduce((a, b) => a + b, 0)).toBe(l.count);
      expect(l.sample.length).toBeLessThanOrEqual(25);
      if (l.topCampaignId) {
        const counts = l.people.filter(p => p.campaign_id).reduce<Record<string, number>>((a, p) => ({ ...a, [p.campaign_id!]: (a[p.campaign_id!] ?? 0) + 1 }), {});
        expect(counts[l.topCampaignId]).toBe(Math.max(...Object.values(counts)));
      }
    }
  });

  it('Create task from a leak: pre-filled title, campaign, KPI, owner = campaign owner, deadline = as-of + 7; created_by user', () => {
    const s = snapshot(ds, end);
    const l = leaks(ds, end).find(x => x.count > 0 && x.topCampaignId)!;
    const d = taskDraftFromLeak(l, s, 'Volunteer A');
    const c = s.campaigns.find(x => x.campaign_id === l.topCampaignId)!;
    expect(d).toMatchObject({ campaign_id: c.campaign_id, owner: c.owner_name, due: addDays(end, 7), status: 'todo' });
    expect(d.title).toBe(LEAK_ACTION[l.key] ?? l.label);
    expect(d.title.length).toBeLessThanOrEqual(60);
    expect(d.kpi).toContain(l.label);
    expect(d.evidence).toContain(String(l.count));
    const w = addTask(seedWorkspace(), d, { by: 'user' });
    expect(w.tasks.at(-1)).toMatchObject({ created_by: 'user', title: d.title, owner: c.owner_name });
    expect(w.tasks.at(-1)!.label).toBeUndefined();
  });

  it('Create task from a flag: campaign flags go to the campaign owner; all-campaign flags to you', () => {
    const s = snapshot(ds, end);
    const flags = diagnose(s).flags;
    expect(flags.length).toBeGreaterThan(0);
    for (const f of flags) {
      const d = taskDraftFromFlag(f, s, 'Me');
      expect(d.due).toBe(addDays(end, 7));
      expect(d.campaign_id).toBe(f.campaign_id);
      expect(d.owner).toBe(f.campaign_id ? s.campaigns.find(c => c.campaign_id === f.campaign_id)!.owner_name : 'Me');
      expect(d.kpi).toBeTruthy();
      expect(d.evidence).toBe(f.evidence);
    }
  });
});

describe('leaks react to data edits', () => {
  it('cancelling three confirmed registrations raises the cancelled leak by exactly three', () => {
    const END = '2025-04-20';
    const base = leaks(ds25, END).find(l => l.key === 'cancelled')!.count;
    const st = statusAsOf(ds25, END);
    const targets = ds25.tables.registrations.filter(r => st.get(r.registration_id)?.status === 'confirmed').slice(0, 3).map(r => r.registration_id);
    const edits = targets.map(id => statusEdit(ds25, id, 'cancelled', endOfDayIST(END), { by: 'user', actor: 't' }));
    expect(leaks(buildDataset(src, edits), END).find(l => l.key === 'cancelled')!.count).toBe(base + 3);
  });
});
