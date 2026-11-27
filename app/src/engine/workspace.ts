import type { DecisionRecord } from './decisions';
import { dayMonth, decisionTaskTitle, LEAK_ACTION, LEAK_NOUN } from './plain';
import { kpiValue, type KpiRef } from './taskKpi';
import { uid } from './uid';
import { addDays, eventDays, istDate, type Dataset, type Edit } from './data';
import { DEFAULT_ASSUMPTIONS, withDefaults, type Assumptions } from './config';
import { fullSnapshot } from './insights';
import { seedBets, type Bet } from './bets';
import type { BetEntry, PlanConfig } from './plan';

export type TaskStatus = 'todo' | 'doing' | 'done';
export interface Task {
  id: string; title: string; description: string;
  campaign_id: string | null; owner: string; due: string | null;
  status: TaskStatus; priority: 'P0' | 'P1' | 'P2';
  /** 'seed' = sample task generated from the diagnosis at workspace creation; 'ai' = ONLY tasks the user confirmed in the copilot */
  created_by: 'user' | 'ai' | 'seed'; created_at: string;
  evidence?: string;     // the data point that triggered the task (insight → action lineage)
  kpi?: string;          // what metric tells us it worked
  /** numeric target for the KPI (e.g. 0 for "waitlisted count → 0"); null = not set */
  kpi_target?: number | null;
  /** 'Sample' marks seeded example tasks so they are never mistaken for team decisions */
  label?: 'Sample';
  /** what happened to this task, oldest first (created, status / owner / deadline changes, edits) */
  history?: TaskEvent[];
  /** live KPI: the metric it moves (see engine/taskKpi.ts) and its value when the task was created */
  kpi_metric?: KpiRef | null;
  kpi_baseline?: number | null;
  kpi_baseline_at?: string;
  /** task category: a bet id ("bet1") or a fix ID from the plan; null = none */
  category?: string | null;
}
export interface TaskEvent { at: string; by: string; text: string }
export interface CampaignMeta { status: 'active' | 'scaling' | 'fixing' | 'paused' | 'stopped'; planned_budget_inr: number | null; notes: string }
export interface Activity { at: string; by: 'user' | 'ai' | 'seed'; text: string }
export interface Workspace {
  version: number;
  edits: Edit[];
  tasks: Task[];
  campaignMeta: Record<string, CampaignMeta>;
  assumptions: Assumptions;
  activity: Activity[];
  /** bets / experiments (see engine/bets.ts); optional so older saves load */
  bets?: Bet[];
  /** decisions applied to the plan (engine/decisions.ts); optional so older saves load */
  decisions?: DecisionRecord[];
  /** the plan (Part 1) as edited in the app; absent = src/config/plan-2026.json as shipped */
  plan?: PlanConfig;
  /** weekly values the bet owners enter for manual indicators (with who and when) */
  betEntries?: BetEntry[];
  // NOTE: copilot conversations are NOT part of the workspace: they stay in each browser (src/copilot/session.ts).
  // Older saves may still carry a `copilot` field; normalizeWorkspace() drops it.
}

export { uid } from './uid';

export type TaskDraft = Omit<Task, 'id' | 'created_by' | 'created_at' | 'label' | 'history'>;
/** Who is creating the task. A copilot ('ai') task exists only after the user clicked Yes — the type demands that proof. */
export type TaskOrigin = { by: 'user' } | { by: 'ai'; confirmedByUser: true };

/** The only way to add a task. Returns a new workspace (immutable) with the task and an activity entry. */
export function addTask(w: Workspace, draft: TaskDraft, origin: TaskOrigin, now = new Date().toISOString()): Workspace {
  if (origin.by === 'ai' && (origin as { confirmedByUser?: unknown }).confirmedByUser !== true)
    throw new Error('A copilot task can only be created after the user confirms it.');
  if (!draft.title?.trim()) throw new Error('A task needs a title.');
  const task: Task = { ...draft, id: uid('T'), created_by: origin.by, created_at: now,
    history: [{ at: now, by: origin.by === 'ai' ? 'Copilot (confirmed)' : 'user', text: 'Created' }] };
  return { ...w, tasks: [...w.tasks, task], activity: [...w.activity, { at: now, by: origin.by, text: `Task created: ${task.title}` }] };
}

/** Upgrade a workspace saved by an older version (missing assumption keys get defaults). */
export function normalizeWorkspace(w: Workspace): Workspace {
  // older saves marked seeded tasks with `simulated: true` and created_by 'user' — re-label them as samples
  const tasks = w.tasks.map(t => ((t as { simulated?: boolean }).simulated ? { ...t, created_by: 'seed' as const, label: 'Sample' as const } : t));
  // conversations are per browser: a conversation left in a (shared) saved workspace by an older version is dropped
  const { copilot: _dropped, ...rest } = w as Workspace & { copilot?: unknown };
  void _dropped;
  return { ...rest, tasks, assumptions: withDefaults(w.assumptions), bets: w.bets ?? seedBets() };
}

/** Starter workspace. With a dataset, seeds a few demo tasks DERIVED from that dataset's own diagnosis
 * (top leaks + SCALE/STOP calls), so every evidence string is computed — nothing is carried over from any
 * particular year's data. Seeded tasks are marked simulated. Without a dataset, the task list starts empty. */
export const WORKSPACE_VERSION = 4;

/** Date the sample tasks are planned from: the as-of date, but never later than the day before the event starts. */
export function seedDate(ds: Dataset, asOf: string): string {
  const start = eventDays(ds.event)[0] ?? istDate(ds.event.event_starts_at);
  return asOf < start ? asOf : addDays(start, -1);
}

/** Sample tasks DERIVED from the dataset's own diagnosis, planned as of the last day before the event (deadlines on or
 * before the event start), each owned by its campaign's owner, spread so no owner gets most of them unless the data
 * leaves no choice. Marked created_by "seed" + label "Sample". */
export function seedTasks(ds: Dataset, asOf: string, assumptions: Assumptions = DEFAULT_ASSUMPTIONS, now = new Date().toISOString()): Task[] {
  const day = seedDate(ds, asOf);
  const start = eventDays(ds.event)[0] ?? istDate(ds.event.event_starts_at);
  const due = (n: number) => { const d = addDays(day, n); return d > start ? start : d; };
  const { s, d, leaks } = fullSnapshot(ds, day, assumptions);
  const byId = new Map(s.campaigns.map(c => [c.campaign_id, c]));
  const load = new Map<string, number>();
  const ownerOf = (cid: string | null) => (cid && byId.get(cid)?.owner_name) || 'Growth lead';
  const tasks: Task[] = [];
  const t = (title: string, description: string, campaign_id: string | null, dueDate: string, priority: Task['priority'], evidence: string, kpi: string, metric?: string) => {
    const owner = ownerOf(campaign_id);
    load.set(owner, (load.get(owner) ?? 0) + 1);
    const kpi_metric = metric ? { metric, campaign_id } : null;
    tasks.push({ id: uid('T'), title, description, campaign_id, owner, due: dueDate, status: 'todo', priority, created_by: 'seed', created_at: now, evidence, kpi, label: 'Sample',
      history: [{ at: now, by: 'sample', text: 'Generated from the diagnosis' }],
      ...(kpi_metric ? { kpi_metric, kpi_baseline: kpiValue(ds, s, kpi_metric), kpi_baseline_at: day } : {}) });
  };
  // leak tasks: one per leak (up to 3), each for one campaign; biggest groups first, preferring owners with the fewest tasks so far
  const cands = leaks.filter(l => l.count > 0).flatMap(l => {
    const by = new Map<string, number>();
    for (const p of l.people) if (p.campaign_id) by.set(p.campaign_id, (by.get(p.campaign_id) ?? 0) + 1);
    return [...by.entries()].map(([cid, n]) => ({ l, cid, n }));
  }).sort((a, b) => b.n - a.n);
  const usedLeaks = new Set<string>();
  for (let cap = 0; usedLeaks.size < 3 && cap < 10; cap++) {
    for (const c of cands) {
      if (usedLeaks.size >= 3 || usedLeaks.has(c.l.key) || (load.get(ownerOf(c.cid)) ?? 0) > cap) continue;
      usedLeaks.add(c.l.key);
      const name = byId.get(c.cid)?.campaign_name ?? c.cid;
      t(LEAK_ACTION[c.l.key] ?? c.l.label, c.l.suggestedAction, c.cid, due(3), tasks.length === 0 ? 'P0' : 'P1',
        `${c.n} of the ${c.l.count} ${LEAK_NOUN[c.l.key] ?? `people in "${c.l.label}"`} came via ${name} (by ${dayMonth(day)}). ${c.l.why}`, `${LEAK_NOUN[c.l.key] ?? c.l.label} at ${name}: count goes down`, `leak:${c.l.key}`);
    }
  }
  // decision tasks: STOP / SCALE calls, preferring owners with the fewest tasks
  // only decisions that still hold on the date the workspace is created, so a sample task never contradicts Channels
  const nowDec = day === asOf ? null : new Map(fullSnapshot(ds, asOf, assumptions).d.recommendations.map(x => [x.campaign_id, x.decision]));
  const recs = d.recommendations.filter(x => (x.decision === 'STOP' || x.decision === 'SCALE') && (!nowDec || nowDec.get(x.campaign_id) === x.decision))
    .sort((a, b) => (load.get(ownerOf(a.campaign_id)) ?? 0) - (load.get(ownerOf(b.campaign_id)) ?? 0) || (a.decision === 'STOP' ? -1 : 1));
  for (const r of recs.slice(0, 2))
    t(decisionTaskTitle(r.decision), `${r.decision === 'STOP' ? 'Stop' : 'Invest more'} per the decision rules.`, r.campaign_id, due(7), 'P1', r.reasons.join(' '), `${r.metricUsed} vs the average`, s.phase === 'pre-event' ? 'cost_per_registration' : 'cost_per_visitor');
  return tasks;
}

export function seedWorkspace(ds?: Dataset, asOf?: string, assumptions: Assumptions = DEFAULT_ASSUMPTIONS): Workspace {
  const now = new Date().toISOString();
  const tasks: Task[] = ds && asOf ? seedTasks(ds, asOf, assumptions, now) : [];
  return {
    version: WORKSPACE_VERSION,
    edits: [],
    tasks,
    campaignMeta: {},
    assumptions: withDefaults(assumptions),
    bets: seedBets(now),
    activity: [{ at: now, by: 'seed', text: ds ? `Workspace created from ${ds.event.event_name ?? 'the source'} data.` : 'Workspace created.' }],
  };
}

/** Change a task and record what changed in its history (and the workspace activity). Immutable. */
export function patchTask(w: Workspace, id: string, p: Partial<TaskDraft>, by: string, now = new Date().toISOString()): Workspace {
  const t = w.tasks.find(x => x.id === id); if (!t) return w;
  const LABEL: Record<string, string> = { status: 'Status', owner: 'Owner', due: 'Deadline', title: 'Title', priority: 'Priority', campaign_id: 'Campaign', kpi: 'KPI', kpi_target: 'KPI target', description: 'Description' };
  const changes = (Object.keys(p) as (keyof TaskDraft)[]).filter(k => k !== 'evidence' && JSON.stringify(p[k] ?? null) !== JSON.stringify(t[k] ?? null));
  if (!changes.length) return w;
  const text = changes.map(k => (['status', 'owner', 'due', 'priority'].includes(k) ? `${LABEL[k]}: ${String(t[k] ?? '—')} → ${String(p[k] ?? '—')}` : `${LABEL[k] ?? k} edited`)).join(' · ');
  const next: Task = { ...t, ...p, history: [...(t.history ?? [{ at: t.created_at, by: t.created_by, text: 'Created' }]), { at: now, by, text }] };
  return { ...w, tasks: w.tasks.map(x => (x.id === id ? next : x)), activity: [...w.activity, { at: now, by: 'user', text: `Task "${next.title}": ${text}` }] };
}
