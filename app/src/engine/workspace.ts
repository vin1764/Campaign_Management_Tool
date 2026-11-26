import { addDays, type Dataset, type Edit } from './data';
import { DEFAULT_ASSUMPTIONS, withDefaults, type Assumptions } from './config';
import { fullSnapshot } from './insights';

export type TaskStatus = 'todo' | 'doing' | 'done';
export interface Task {
  id: string; title: string; description: string;
  campaign_id: string | null; owner: string; due: string | null;
  status: TaskStatus; priority: 'P0' | 'P1' | 'P2';
  created_by: 'user' | 'ai'; created_at: string;
  evidence?: string;     // the data point that triggered the task (insight → action lineage)
  kpi?: string;          // what metric tells us it worked
  simulated?: boolean;   // seeded demo task (not from the source dataset)
}
export interface CampaignMeta { status: 'active' | 'scaling' | 'fixing' | 'paused' | 'stopped'; planned_budget_inr: number | null; notes: string }
export interface Activity { at: string; by: 'user' | 'ai'; text: string }
export interface Workspace {
  version: number;
  edits: Edit[];
  tasks: Task[];
  campaignMeta: Record<string, CampaignMeta>;
  assumptions: Assumptions;
  activity: Activity[];
}

export const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Upgrade a workspace saved by an older version (missing assumption keys get defaults). */
export function normalizeWorkspace(w: Workspace): Workspace {
  return { ...w, assumptions: withDefaults(w.assumptions) };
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
      due, status: 'todo', priority, created_by: 'user', created_at: now, evidence, kpi, simulated: true });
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
    version: 2,
    edits: [],
    tasks,
    campaignMeta: {},
    assumptions: withDefaults(assumptions),
    activity: [{ at: now, by: 'user', text: ds ? `Workspace created from ${ds.event.event_name ?? 'the source'} data.` : 'Workspace created.' }],
  };
}
