import { uid } from './uid';
import { addDays, type Dataset, type Edit } from './data';
import { DEFAULT_ASSUMPTIONS, withDefaults, type Assumptions } from './config';
import { fullSnapshot } from './insights';
import { seedBets, type Bet } from './bets';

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
}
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
  /** copilot conversation for this dataset (shape owned by src/copilot/session.ts) */
  copilot?: { history: unknown[]; turns: unknown[] };
}

export { uid } from './uid';

export type TaskDraft = Omit<Task, 'id' | 'created_by' | 'created_at' | 'label'>;
/** Who is creating the task. A copilot ('ai') task exists only after the user clicked Yes — the type demands that proof. */
export type TaskOrigin = { by: 'user' } | { by: 'ai'; confirmedByUser: true };

/** The only way to add a task. Returns a new workspace (immutable) with the task and an activity entry. */
export function addTask(w: Workspace, draft: TaskDraft, origin: TaskOrigin, now = new Date().toISOString()): Workspace {
  if (origin.by === 'ai' && (origin as { confirmedByUser?: unknown }).confirmedByUser !== true)
    throw new Error('A copilot task can only be created after the user confirms it.');
  if (!draft.title?.trim()) throw new Error('A task needs a title.');
  const task: Task = { ...draft, id: uid('T'), created_by: origin.by, created_at: now };
  return { ...w, tasks: [...w.tasks, task], activity: [...w.activity, { at: now, by: origin.by, text: `Task created: ${task.title}` }] };
}

/** Upgrade a workspace saved by an older version (missing assumption keys get defaults). */
export function normalizeWorkspace(w: Workspace): Workspace {
  // older saves marked seeded tasks with `simulated: true` and created_by 'user' — re-label them as samples
  const tasks = w.tasks.map(t => ((t as { simulated?: boolean }).simulated ? { ...t, created_by: 'seed' as const, label: 'Sample' as const } : t));
  return { ...w, tasks, assumptions: withDefaults(w.assumptions), bets: w.bets ?? seedBets() };
}

/** Starter workspace. With a dataset, seeds a few demo tasks DERIVED from that dataset's own diagnosis
 * (top leaks + SCALE/STOP calls), so every evidence string is computed — nothing is carried over from any
 * particular year's data. Seeded tasks are marked simulated. Without a dataset, the task list starts empty. */
export function seedWorkspace(ds?: Dataset, asOf?: string, assumptions: Assumptions = DEFAULT_ASSUMPTIONS): Workspace {
  const now = new Date().toISOString();
  const tasks: Task[] = [];
  if (ds && asOf) {
    const { s, d, leaks } = fullSnapshot(ds, asOf, assumptions);
    const byName = new Map(s.campaigns.map(c => [c.campaign_name, c]));
    const byId = new Map(s.campaigns.map(c => [c.campaign_id, c]));
    const t = (title: string, description: string, campaign_id: string | null, due: string, priority: Task['priority'], evidence: string, kpi: string): Task => ({
      id: uid('T'), title, description, campaign_id, owner: (campaign_id && byId.get(campaign_id)?.owner_name) || 'Growth lead',
      due, status: 'todo', priority, created_by: 'seed', created_at: now, evidence, kpi, label: 'Sample' });
    for (const l of [...leaks].filter(x => x.count > 0).sort((a, b) => b.count - a.count).slice(0, 3)) {
      const top = Object.entries(l.byCampaign).sort((a, b) => b[1] - a[1])[0];
      const cm = top ? byName.get(top[0]) : undefined;
      tasks.push(t(l.label, l.suggestedAction, cm?.campaign_id ?? null, addDays(asOf, 3), tasks.length === 0 ? 'P0' : 'P1',
        `${l.count} people as of ${asOf}${top ? ` (largest group: ${top[0]}, ${top[1]})` : ''}. ${l.why}`, `${l.label}: count goes down`));
    }
    for (const r of d.recommendations.filter(x => x.decision === 'STOP' || x.decision === 'SCALE').slice(0, 2)) {
      tasks.push(t(`${r.decision === 'STOP' ? 'Cut spend on' : 'Scale'} ${r.campaign_name}`, `${r.decision} per the decision rules.`, r.campaign_id, addDays(asOf, 7), 'P1',
        r.reasons.join(' '), `${r.metricUsed} vs blended`));
    }
  }
  return {
    version: 3,
    edits: [],
    tasks,
    campaignMeta: {},
    assumptions: withDefaults(assumptions),
    bets: seedBets(now),
    activity: [{ at: now, by: 'seed', text: ds ? `Workspace created from ${ds.event.event_name ?? 'the source'} data.` : 'Workspace created.' }],
  };
}
