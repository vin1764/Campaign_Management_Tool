// Applying a decision changes the PLAN only (never the data), logs a snapshot, and can be undone exactly.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../data';
import { applyDecision, planView, plannedOf, previewDecision, resultSoFar, undoDecision } from '../decisions';
import { diagnose } from '../insights';
import { snapshot } from '../metrics';
import { seedWorkspace } from '../workspace';
import { generated, repoFile } from './helpers';

const src = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const END = '2025-04-20';
const ds = buildDataset(src);
const s = snapshot(ds, END);
const d = diagnose(s);
const ws0 = seedWorkspace(ds, END);
const rec = (k: string) => d.recommendations.find(r => r.decision === k)!;
// With the deck's show-up (gate ÷ confirmed) no 2025 campaign meets the Stop rule; the mechanics are tested on the
// costliest campaign given a Stop decision (applying is about the plan, not about which rule produced it).
const costliest = [...d.recommendations].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
const STOP_REC = d.recommendations.find(r => r.decision === 'STOP') ?? { ...costliest, decision: 'STOP' as const };

describe('Stop, then Undo', () => {
  const stop = STOP_REC;
  const { ws, record } = applyDecision(ws0, s, { rec: stop, flags: d.flags, by: 'Growth lead', owner: 'Nisha Rao' });
  it('stops the campaign in the plan (no new spend), creates a wind-down task, logs the numbers', () => {
    expect(ws.campaignMeta[stop.campaign_id]).toMatchObject({ status: 'stopped', planned_budget_inr: Math.round(s.campaigns.find(c => c.campaign_id === stop.campaign_id)!.spend) });
    expect(record.task_ids).toHaveLength(1);
    expect(ws.tasks.find(t => t.id === record.task_ids[0])!.title).toMatch(/^Wind down/);
    expect(record.snapshot).toMatchObject({ metric: stop.metricUsed, value: stop.value, benchmark: stop.benchmark });
    expect(ws.decisions).toHaveLength(1);
  });
  it('never touches the source data or the data edits', () => {
    expect(ws.edits).toEqual(ws0.edits);
    expect(snapshot(buildDataset(src, ws.edits), END).totals).toEqual(s.totals);
  });
  it('Undo restores the plan exactly and removes the untouched task', () => {
    const back = undoDecision(ws, record.id);
    expect(back.campaignMeta).toEqual(ws0.campaignMeta);
    expect(back.tasks.map(t => t.id)).toEqual(ws0.tasks.map(t => t.id));
    expect(back.decisions![0].undone_at).toBeTruthy();
    expect(undoDecision(back, record.id)).toBe(back); // idempotent
  });
});

describe('Fix, Invest more, Keep', () => {
  it('Fix: status fixing, one task per flag of that campaign', () => {
    const fix = rec('FIX');
    const n = d.flags.filter(f => f.campaign_id === fix.campaign_id && f.kind !== 'goal gap').length;
    const { ws, record } = applyDecision(ws0, s, { rec: fix, flags: d.flags, by: 'me', owner: 'me' });
    expect(ws.campaignMeta[fix.campaign_id].status).toBe('fixing');
    expect(record.task_ids).toHaveLength(Math.max(1, n));
  });
  it('Invest more: moves planned budget (total unchanged, never over budget), refuses more than the source has left', () => {
    const scale = rec('SCALE');
    const from = STOP_REC.campaign_id;
    const spare = plannedOf(ws0, s, from) - s.campaigns.find(c => c.campaign_id === from)!.spend;
    expect(previewDecision(ws0, s, { rec: scale, flags: d.flags, owner: 'me', move: { from, amount: spare + 1 } }).error).toMatch(/left to move/);
    // give the source a planned budget with room, then move part of it
    const ws1 = { ...ws0, campaignMeta: { ...ws0.campaignMeta, [from]: { status: 'active' as const, planned_budget_inr: Math.round(s.campaigns.find(c => c.campaign_id === from)!.spend) + 10000, notes: '' } } };
    const before = planView(ws1, s);
    const { ws, record } = applyDecision(ws1, s, { rec: scale, flags: d.flags, by: 'me', owner: 'me', move: { from, amount: 10000 } });
    const after = planView(ws, s);
    expect(after.planned).toBe(before.planned);
    expect(after.unallocated).toBe(before.unallocated);
    expect(ws.campaignMeta[scale.campaign_id].status).toBe('scaling');
    expect(record.move).toMatchObject({ from, amount: 10000 });
    expect(Number.isFinite(record.move!.gained)).toBe(true);
    const back = undoDecision(ws, record.id);
    expect(back.campaignMeta).toEqual(ws1.campaignMeta);
  });
  it('Keep: a review date 14 days out and a review task', () => {
    const keep = d.recommendations[0];
    const { ws, record } = applyDecision(ws0, s, { rec: { ...keep, decision: 'KEEP' }, flags: d.flags, by: 'me', owner: 'me' });
    expect(record.review_date).toBe('2025-05-04');
    expect(ws.tasks.find(t => t.id === record.task_ids[0])!.due).toBe('2025-05-04');
  });
  it('result so far compares the logged numbers with the active data', () => {
    const { record } = applyDecision(ws0, s, { rec: STOP_REC, flags: d.flags, by: 'me', owner: 'me' });
    const r = resultSoFar(s, record)!;
    expect(r.value).toBe(record.snapshot.value);
    expect(r.visitors).toBe(record.snapshot.visitors);
  });
});

describe('plan view on any data', () => {
  it.each([['2025', () => src], ['2026 generated', generated]] as const)('%s: planned = sum of plans (spend when no plan), unallocated = budget − planned', (_n, get) => {
    const ds2 = buildDataset(get()); const end = String(ds2.event.history_end).slice(0, 10); const s2 = snapshot(ds2, end);
    const p = planView(seedWorkspace(ds2, end), s2);
    expect(p.planned).toBeCloseTo(s2.campaigns.reduce((a, c) => a + Math.max(0, c.spend), 0), 6);
    if (p.budget != null) expect(p.unallocated).toBeCloseTo(p.budget - p.planned, 6);
  });
});

describe('copilot tools', () => {
  it('propose_decision previews and changes nothing; list_decisions shows applied decisions with result so far', async () => {
    const { executeTool } = await import('../../copilot/tools');
    const ctx = { ds, s, ws: ws0, asOf: END, datasetLabel: 'test' };
    const stop = STOP_REC;
    const before = JSON.stringify(ws0);
    const p = executeTool(ctx, 'propose_decision', { campaign: stop.campaign_name }) as { ok: boolean; result: Record<string, unknown> };
    expect(p.ok).toBe(true);
    // the copilot proposes the ENGINE's decision for that campaign (Fix for Creators with the deck show-up), never applies it
    const engineWord = { STOP: 'Stop', FIX: 'Fix', SCALE: 'Invest more', KEEP: 'Keep' }[d.recommendations.find(r => r.campaign_id === stop.campaign_id)!.decision];
    expect(p.result).toMatchObject({ decision: engineWord, applied: false });
    expect((p.result.changes as string[]).length).toBeGreaterThan(0);
    expect(JSON.stringify(ws0)).toBe(before);
    const { ws } = applyDecision(ws0, s, { rec: stop, flags: d.flags, by: 'me', owner: 'me' });
    const l = executeTool({ ...ctx, ws }, 'list_decisions', {}) as { ok: boolean; result: { decisions: { decision: string; then: number; now: number; undone: boolean }[] } };
    expect(l.result.decisions).toHaveLength(1);
    expect(l.result.decisions[0]).toMatchObject({ decision: 'Stop', undone: false });
    expect(l.result.decisions[0].then).toBe(l.result.decisions[0].now);
  });
});
