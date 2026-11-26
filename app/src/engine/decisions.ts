// Apply a decision to the PLAN (never the source data): Stop / Fix / Invest more / Keep change the campaign's plan
// (status, planned budget), create the follow-up tasks and log a snapshot of the numbers at that moment, so the
// decision log can show "result so far" and undo it exactly. Pure functions over the workspace.
import { addDays } from './data';
import { simulateReallocation, type Flag, type Recommendation } from './insights';
import type { Snapshot } from './metrics';
import { addTask, uid, type CampaignMeta, type Task, type TaskDraft, type Workspace } from './workspace';

export type Decision = 'SCALE' | 'KEEP' | 'FIX' | 'STOP';
export interface PlanMove { from: string; amount: number }
export interface DecisionRecord {
  id: string; at: string; by: string; as_of: string;
  campaign_id: string; campaign_name: string; decision: Decision;
  /** the numbers when it was applied */
  snapshot: { metric: string; value: number | null; benchmark: number | null; show_rate: number | null; spend: number; visitors: number; registered: number };
  /** what applying it is expected to do, in plain words (estimates are marked) */
  expected: string;
  /** plan before / after, per campaign touched (for Undo) */
  before: Record<string, CampaignMeta | null>;
  after: Record<string, CampaignMeta>;
  move?: PlanMove & { gained: number | null };
  task_ids: string[];
  review_date?: string;
  undone_at?: string;
}

const blank: CampaignMeta = { status: 'active', planned_budget_inr: null, notes: '' };
const metaOf = (w: Workspace, id: string): CampaignMeta => ({ ...blank, ...w.campaignMeta[id] });
const LABEL: Record<Decision, string> = { SCALE: 'Invest more', KEEP: 'Keep', FIX: 'Fix', STOP: 'Stop' };
export const decisionWord = (d: Decision) => LABEL[d];

/** the planned budget of a campaign: the team's plan, or (no plan entered) what it has spent so far */
export const plannedOf = (w: Workspace, s: Snapshot, id: string) => {
  const c = s.campaigns.find(x => x.campaign_id === id);
  return w.campaignMeta[id]?.planned_budget_inr ?? Math.max(0, c?.spend ?? 0);
};

/** Plan view: planned vs spent per campaign, and what is left of the budget in force (never negative by construction) */
export function planView(w: Workspace, s: Snapshot) {
  const rows = s.campaigns.map(c => ({ id: c.campaign_id, name: c.campaign_name, planned: plannedOf(w, s, c.campaign_id), spent: Math.max(0, c.spend), status: metaOf(w, c.campaign_id).status }));
  const planned = rows.reduce((a, r) => a + r.planned, 0);
  const budget = s.totals.budget;
  return { rows, planned, budget, unallocated: budget == null ? null : budget - planned };
}

const FLAG_ACTION: Record<string, string> = {
  'show-up bottleneck': 'Send turn-up reminders to confirmed people', 'conversion bottleneck': 'Send registration reminders to people who gave details',
  'inefficient spend': 'Cut the cost per visitor', 'momentum drop': 'Find out why registrations slowed', 'budget pacing': 'Bring spend back on its budget pace',
};

export interface ApplyInput { rec: Recommendation; flags: Flag[]; by: string; owner: string; move?: PlanMove; now?: string }

/** What applying would do, without doing it (for the confirm sheet and the copilot's propose_decision). */
export function previewDecision(w: Workspace, s: Snapshot, i: Omit<ApplyInput, 'by' | 'now'>): { lines: string[]; error: string | null; gained: number | null } {
  const c = s.campaigns.find(x => x.campaign_id === i.rec.campaign_id);
  if (!c) return { lines: [], error: 'This campaign is not in the active data.', gained: null };
  const lines: string[] = [];
  let gained: number | null = null;
  const fmtInr = (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`;
  switch (i.rec.decision) {
    case 'STOP':
      lines.push(`Plan status → stopped; no new spend (planned budget → ${fmtInr(Math.max(0, c.spend))}, what is already spent).`);
      lines.push('Task: wind it down (stop new spend, pause ads, tell partners).');
      break;
    case 'FIX': {
      const fs = i.flags.filter(f => f.campaign_id === c.campaign_id && f.kind !== 'goal gap');
      lines.push('Plan status → fixing.');
      for (const f of fs) lines.push(`Task: ${FLAG_ACTION[f.kind] ?? f.message.replace(/\.$/, '')}.`);
      if (!fs.length) lines.push('Task: find out what holds it back (no flag names a cause).');
      break;
    }
    case 'SCALE': {
      if (!i.move || !(i.move.amount > 0)) return { lines: [], error: 'Pick where the money comes from and how much.', gained: null };
      if (i.move.from === c.campaign_id) return { lines: [], error: 'Pick a different campaign to move money from.', gained: null };
      const from = s.campaigns.find(x => x.campaign_id === i.move!.from);
      if (!from) return { lines: [], error: 'The source campaign is not in the active data.', gained: null };
      const spare = plannedOf(w, s, from.campaign_id) - Math.max(0, from.spend);
      if (i.move.amount > spare) return { lines: [], error: `${from.campaign_name} has only ${fmtInr(Math.max(0, spare))} of planned budget left to move.`, gained: null };
      try { gained = simulateReallocation(s, from.campaign_id, c.campaign_id, i.move.amount).net; } catch { gained = null; }
      lines.push(`Planned budget: ${fmtInr(i.move.amount)} moves from ${from.campaign_name} to ${c.campaign_name} (the total stays the same).`);
      lines.push(`Plan status → scaling.${gained != null ? ` Expected: about ${gained >= 0 ? '+' : ''}${gained} visitors (estimate).` : ''}`);
      break;
    }
    case 'KEEP':
      lines.push(`Review on ${addDays(s.asOf, 14)}; a review task is created for the owner.`);
      break;
  }
  return { lines, error: null, gained };
}

/** Apply: change the plan, create the tasks, log the record. Returns the new workspace and the record. */
export function applyDecision(w: Workspace, s: Snapshot, i: ApplyInput): { ws: Workspace; record: DecisionRecord } {
  const now = i.now ?? new Date().toISOString();
  const pv = previewDecision(w, s, i);
  if (pv.error) throw new Error(pv.error);
  const c = s.campaigns.find(x => x.campaign_id === i.rec.campaign_id)!;
  const ids = [c.campaign_id, ...(i.rec.decision === 'SCALE' && i.move ? [i.move.from] : [])];
  const before: Record<string, CampaignMeta | null> = Object.fromEntries(ids.map(id => [id, w.campaignMeta[id] ? { ...w.campaignMeta[id] } : null]));
  const after: Record<string, CampaignMeta> = {};
  const drafts: TaskDraft[] = [];
  const base = (title: string, due: string, kpi: string, metric: string | null): TaskDraft => ({ title, description: `${LABEL[i.rec.decision]} ${c.campaign_name}: ${i.rec.reasons.join(' ')}`, campaign_id: c.campaign_id, owner: i.owner, due, status: 'todo', priority: 'P1', kpi, kpi_target: null, evidence: i.rec.reasons.join(' '), kpi_metric: metric ? { metric, campaign_id: c.campaign_id } : null });
  const post = s.phase !== 'pre-event';
  let review: string | undefined;
  switch (i.rec.decision) {
    case 'STOP':
      after[c.campaign_id] = { ...metaOf(w, c.campaign_id), status: 'stopped', planned_budget_inr: Math.max(0, Math.round(c.spend)) };
      drafts.push(base('Wind down: stop new spend and pause ads', addDays(s.asOf, 3), 'Net spend stays flat', 'spend'));
      break;
    case 'FIX': {
      after[c.campaign_id] = { ...metaOf(w, c.campaign_id), status: 'fixing' };
      const fs = i.flags.filter(f => f.campaign_id === c.campaign_id && f.kind !== 'goal gap');
      for (const f of fs) drafts.push(base(FLAG_ACTION[f.kind] ?? f.message.replace(/\.$/, ''), addDays(s.asOf, 7), f.evidence,
        f.kind === 'show-up bottleneck' ? 'show_up_rate' : f.kind === 'conversion bottleneck' ? 'reg_rate' : f.kind === 'inefficient spend' ? (post ? 'cost_per_visitor' : 'cost_per_registration') : null));
      if (!fs.length) drafts.push(base('Find out what holds this campaign back', addDays(s.asOf, 7), i.rec.metricUsed, post ? 'cost_per_visitor' : 'cost_per_registration'));
      break;
    }
    case 'SCALE': {
      const m = i.move!;
      after[m.from] = { ...metaOf(w, m.from), planned_budget_inr: plannedOf(w, s, m.from) - m.amount };
      after[c.campaign_id] = { ...metaOf(w, c.campaign_id), status: 'scaling', planned_budget_inr: plannedOf(w, s, c.campaign_id) + m.amount };
      drafts.push(base('Put the extra budget to work', addDays(s.asOf, 7), post ? 'Visitors from this campaign' : 'Registrations from this campaign', post ? 'visitors' : 'registrations'));
      break;
    }
    case 'KEEP':
      review = addDays(s.asOf, 14);
      after[c.campaign_id] = { ...metaOf(w, c.campaign_id), notes: [metaOf(w, c.campaign_id).notes, `Keep — review on ${review}`].filter(Boolean).join(' · ') };
      drafts.push(base('Review the decision with fresh data', review, i.rec.metricUsed, post ? 'cost_per_visitor' : 'cost_per_registration'));
      break;
  }
  let ws: Workspace = { ...w, campaignMeta: { ...w.campaignMeta, ...after } };
  const before_ids = new Set(ws.tasks.map(t => t.id));
  for (const d of drafts) ws = addTask(ws, d, { by: 'user' }, now);
  const task_ids = ws.tasks.filter(t => !before_ids.has(t.id)).map(t => t.id);
  const record: DecisionRecord = {
    id: uid('D'), at: now, by: i.by, as_of: s.asOf, campaign_id: c.campaign_id, campaign_name: c.campaign_name, decision: i.rec.decision,
    snapshot: { metric: i.rec.metricUsed, value: i.rec.value, benchmark: i.rec.benchmark, show_rate: c.showRate, spend: c.spend, visitors: c.visitors, registered: c.registered },
    expected: pv.lines.join(' '), before, after, task_ids, ...(i.move ? { move: { ...i.move, gained: pv.gained } } : {}), ...(review ? { review_date: review } : {}),
  };
  ws = { ...ws, decisions: [...(ws.decisions ?? []), record], activity: [...ws.activity, { at: now, by: 'user', text: `Decision applied: ${LABEL[i.rec.decision]} ${c.campaign_name}` }] };
  return { ws, record };
}

/** Undo: restore the plan of every campaign it touched and remove the tasks it created that nobody has changed since. */
export function undoDecision(w: Workspace, id: string, now = new Date().toISOString()): Workspace {
  const r = (w.decisions ?? []).find(x => x.id === id);
  if (!r || r.undone_at) return w;
  const meta = { ...w.campaignMeta };
  for (const [cid, m] of Object.entries(r.before)) { if (m) meta[cid] = m; else delete meta[cid]; }
  const untouched = (t: Task) => r.task_ids.includes(t.id) && (t.history ?? []).length <= 1 && t.status === 'todo';
  return {
    ...w, campaignMeta: meta, tasks: w.tasks.filter(t => !untouched(t)),
    decisions: (w.decisions ?? []).map(x => (x.id === id ? { ...x, undone_at: now } : x)),
    activity: [...w.activity, { at: now, by: 'user', text: `Decision undone: ${LABEL[r.decision]} ${r.campaign_name}` }],
  };
}

/** "Result so far": the decision's metric then vs now (and turn-up), from the active data. */
export function resultSoFar(s: Snapshot, r: DecisionRecord): { value: number | null; then: number | null; show_rate: number | null; show_then: number | null; visitors: number; visitors_then: number } | null {
  const c = s.campaigns.find(x => x.campaign_id === r.campaign_id);
  if (!c) return null;
  const post = s.phase !== 'pre-event';
  return { value: post ? c.cpv : c.cpr, then: r.snapshot.value, show_rate: c.showRate, show_then: r.snapshot.show_rate, visitors: c.visitors, visitors_then: r.snapshot.visitors };
}
