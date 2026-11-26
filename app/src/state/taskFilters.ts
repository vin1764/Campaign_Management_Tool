import { addDays } from '../engine/data';
import type { CampaignMeta, Task } from '../engine/workspace';

/** Deadlines are judged against the as-of date, not today's date, so the board matches the snapshot being viewed. */
export const isOverdue = (t: Task, asOf: string) => !!t.due && t.status !== 'done' && t.due < asOf;
export const dueWithin7 = (t: Task, asOf: string) => !!t.due && t.status !== 'done' && t.due >= asOf && t.due <= addDays(asOf, 7);

export const CAMPAIGN_STATUSES: CampaignMeta['status'][] = ['active', 'scaling', 'fixing', 'paused', 'stopped'];
