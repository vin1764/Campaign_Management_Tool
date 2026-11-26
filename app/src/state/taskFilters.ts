import { addDays } from '../engine/data';
import type { CampaignMeta, Task, TaskDraft } from '../engine/workspace';

/** Deadlines are judged against the as-of date, not today's date, so the board matches the snapshot being viewed. */
export const isOverdue = (t: Task, asOf: string) => !!t.due && t.status !== 'done' && t.due < asOf;
export const dueWithin7 = (t: Task, asOf: string) => !!t.due && t.status !== 'done' && t.due >= asOf && t.due <= addDays(asOf, 7);

export const CAMPAIGN_STATUSES: CampaignMeta['status'][] = ['active', 'scaling', 'fixing', 'paused', 'stopped'];

/** Validation shared by every place that saves a task draft. Returns an error message or null. */
export function draftError(d: TaskDraft): string | null {
  if (!d.title.trim()) return 'A task needs a title.';
  if (!d.owner.trim()) return 'A task needs an owner.';
  if (d.kpi_target != null && !Number.isFinite(d.kpi_target)) return 'KPI target must be a number.';
  return null;
}
