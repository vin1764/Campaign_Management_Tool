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
  it('bottleneck strip: rates per nested step, gate steps not observable before the event, weakest highlighted', () => {
    const p = bottleneckStrip(snapshot(ds, pre));
    expect(p.slice(2).every(x => !x.observable && x.rate === null && !x.weakest)).toBe(true);
    const s = snapshot(ds, end), b = bottleneckStrip(s), F = s.totals.funnel;
    expect(b.map(x => x.rate)).toEqual([F.registered / F.identified, F.confirmed / F.registered, F.reachedGate / F.confirmed, F.admitted / F.reachedGate]);
    const weakest = b.filter(x => x.weakest);
    expect(weakest.length).toBeGreaterThanOrEqual(1);
    expect(weakest[0].rate).toBe(Math.min(...b.map(x => x.rate!)));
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
    expect(d.title).toContain(l.label);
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
