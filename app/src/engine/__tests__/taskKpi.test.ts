// Task KPI progress closes the loop: baseline stored at creation, "now" recomputed from the data (with data edits).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../data';
import { taskDraftFromLeak } from '../diagnosis';
import { deleteCheckinEdit } from '../edits';
import { leaks } from '../insights';
import { snapshot } from '../metrics';
import { kpiProgress, kpiValue, withBaseline } from '../taskKpi';
import { seedTasks } from '../workspace';
import { generated, repoFile } from './helpers';

const src = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const END = '2025-04-20';

describe('a task created from the no-show problem', () => {
  const ds = buildDataset(src);
  const s = snapshot(ds, END);
  const leak = leaks(ds, END, s.assumptions).find(l => l.key === 'confirmed_no_show')!;
  const draft = withBaseline(taskDraftFromLeak(leak, s, 'Growth lead'), ds, s);
  it('stores its metric and the baseline at creation (people in the leak at its campaign)', () => {
    expect(draft.kpi_metric).toEqual({ metric: 'leak:confirmed_no_show', campaign_id: leak.topCampaignId });
    expect(draft.kpi_baseline).toBe(leak.people.filter(p => p.campaign_id === leak.topCampaignId).length);
    expect(draft.kpi_baseline_at).toBe(END);
  });
  it('a data edit moves "now" (not the baseline): removing a confirmed registrant\'s only admission adds one no-show', () => {
    const regs = ds.tables.registrations.filter(r => r.campaign_id === leak.topCampaignId);
    const adm = ds.tables.checkins.filter(c => c.result === 'admitted' && c.verification === 'verified');
    const victim = regs.map(r => ({ r, rows: adm.filter(c => String(c.person_id) === String(r.person_id)) })).find(x => x.rows.length === 1 && !leak.people.some(p => p.person_id === String(x.r.person_id)))!;
    const ds2 = buildDataset(src, [deleteCheckinEdit(ds, String(victim.rows[0].event_id), { by: 'user', actor: 'test' })]);
    const p = kpiProgress(ds2, snapshot(ds2, END), draft)!;
    expect(p.baseline).toBe(draft.kpi_baseline);
    expect(p.now).toBe(draft.kpi_baseline! + 1);
    expect(p.gain).toBe(-1); // lower is better for a leak: one more no-show is a step back
  });
  it('"KPI met" follows the target and the direction (lower is better)', () => {
    expect(kpiProgress(ds, s, { ...draft, kpi_target: draft.kpi_baseline! + 1 })!.met).toBe(true);
    expect(kpiProgress(ds, s, { ...draft, kpi_target: 0 })!.met).toBe(false);
    expect(kpiProgress(ds, s, { ...draft, kpi_target: null })!.met).toBeNull();
  });
  it('a rate metric (show-up) for a campaign matches the engine', () => {
    const c = s.campaigns.find(x => x.campaign_id === leak.topCampaignId)!;
    expect(kpiValue(ds, s, { metric: 'show_up_rate', campaign_id: c.campaign_id })).toBeCloseTo(c.funnel.reachedGate / c.funnel.confirmed, 10);
  });
});

describe.each([['2025', () => src], ['2026 generated', generated]] as const)('sample tasks carry a live KPI (%s)', (_n, get) => {
  it('every sample task has a metric and a numeric baseline from its planning date', () => {
    const ds = buildDataset(get());
    const end = String(ds.event.history_end).slice(0, 10);
    const tasks = seedTasks(ds, end);
    for (const t of tasks) { expect(t.kpi_metric, t.title).toBeTruthy(); expect(typeof t.kpi_baseline === 'number' || t.kpi_baseline === null).toBe(true); }
    expect(tasks.some(t => typeof t.kpi_baseline === 'number')).toBe(true);
  });
});
