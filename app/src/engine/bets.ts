// Bets / experiments: a generic object the team fills in (Part 1 of the strategy will supply the content).
// A bet's KPI is chosen from a catalog of metrics the ENGINE can compute, so adding a bet is a data change, not code.

import type { CampaignMetrics, Snapshot } from './metrics';
import { uid } from './uid';

export type BetStatus = 'draft' | 'running' | 'scaled' | 'changed' | 'stopped';
export type BetKpiKey = 'show_up_rate' | 'attend_rate' | 'reg_rate' | 'confirmed_rate' | 'cost_per_visitor' | 'cost_per_registration' | 'visitors' | 'registrations' | 'identified' | 'spend';

export interface Bet {
  id: string;
  name: string;
  hypothesis: string;
  owner: string;
  budget_inr: number | null;
  /** empty = the bet is measured on all campaigns */
  campaign_ids: string[];
  kpi: BetKpiKey;
  kpi_target: number | null;
  /** how the comparison group is formed (free text, e.g. "2 similar colleges not contacted") */
  holdout: string;
  /** expected lift as entered by the team (an assumption, not a finding) */
  expected_lift: string;
  /** thresholds on the KPI value: reaching `scale` → scale; crossing `stop` → stop; crossing `change` → change */
  thresholds: { scale: number | null; change: number | null; stop: number | null };
  status: BetStatus;
  notes: string;
  created_at: string;
  label?: 'Sample';
}

export interface BetKpiDef { key: BetKpiKey; label: string; unit: 'share' | 'inr' | 'count'; better: 'higher' | 'lower' }

export const BET_KPIS: BetKpiDef[] = [
  { key: 'show_up_rate', label: 'Show-up', unit: 'share', better: 'higher' },
  { key: 'attend_rate', label: 'Attend', unit: 'share', better: 'higher' },
  { key: 'reg_rate', label: 'Gave details → registered rate', unit: 'share', better: 'higher' },
  { key: 'confirmed_rate', label: 'Registered → confirmed rate', unit: 'share', better: 'higher' },
  { key: 'cost_per_visitor', label: 'Cost per visitor, incl. unpaid campaigns', unit: 'inr', better: 'lower' },
  { key: 'cost_per_registration', label: 'Cost per registration', unit: 'inr', better: 'lower' },
  { key: 'visitors', label: 'Visitors', unit: 'count', better: 'higher' },
  { key: 'registrations', label: 'Registrations', unit: 'count', better: 'higher' },
  { key: 'identified', label: 'People who gave details', unit: 'count', better: 'higher' },
  { key: 'spend', label: 'Net spend', unit: 'inr', better: 'lower' },
];
export const kpiDef = (k: BetKpiKey) => BET_KPIS.find(x => x.key === k)!;

const div = (a: number, b: number) => (b > 0 ? a / b : null);

/** Current value of a bet's KPI on the snapshot, over its linked campaigns (all campaigns when none are linked).
 * null = not measurable from the data at this date (e.g. show-up before the event, cost with no spend). */
export function betKpiValue(s: Snapshot, bet: Pick<Bet, 'kpi' | 'campaign_ids'>): { value: number | null; campaigns: string[]; missing: string[] } {
  const ids = new Set(s.campaigns.map(c => c.campaign_id));
  const missing = bet.campaign_ids.filter(id => !ids.has(id));
  const cs: CampaignMetrics[] = bet.campaign_ids.length ? s.campaigns.filter(c => bet.campaign_ids.includes(c.campaign_id)) : s.campaigns;
  const sum = (f: (c: CampaignMetrics) => number) => cs.reduce((a, c) => a + f(c), 0);
  const post = s.phase !== 'pre-event';
  const spend = sum(c => c.spend);
  let value: number | null;
  switch (bet.kpi) {
    case 'show_up_rate': value = post ? div(sum(c => c.funnel.reachedGate), sum(c => c.funnel.confirmed)) : null; break;
    case 'attend_rate': value = post ? div(sum(c => c.visitors), sum(c => c.identified)) : null; break;
    case 'reg_rate': value = div(sum(c => c.registered), sum(c => c.identified)); break;
    case 'confirmed_rate': value = div(sum(c => c.funnel.confirmed), sum(c => c.registered)); break;
    case 'cost_per_visitor': value = post && spend > 0 ? div(spend, sum(c => c.visitors)) : null; break;
    case 'cost_per_registration': value = spend > 0 ? div(spend, sum(c => c.registered)) : null; break;
    case 'visitors': value = sum(c => c.visitors); break;
    case 'registrations': value = sum(c => c.registered); break;
    case 'identified': value = sum(c => c.identified); break;
    case 'spend': value = spend; break;
  }
  if (bet.campaign_ids.length && !cs.length) value = null;
  return { value, campaigns: cs.map(c => c.campaign_id), missing };
}

export type BetSuggestion = 'scale' | 'change' | 'stop' | 'keep running' | 'not measurable yet' | 'no thresholds set';

/** Compare the KPI's current value with the bet's thresholds (direction from the KPI: higher or lower is better). */
export function suggestBetStatus(value: number | null, bet: Pick<Bet, 'kpi' | 'thresholds'>): { suggestion: BetSuggestion; reason: string } {
  const { scale, change, stop } = bet.thresholds;
  if (scale == null && change == null && stop == null) return { suggestion: 'no thresholds set', reason: 'Add scale / change / stop thresholds to get a suggestion.' };
  if (value == null) return { suggestion: 'not measurable yet', reason: 'The data cannot produce this KPI at the selected date.' };
  const higher = kpiDef(bet.kpi).better === 'higher';
  const worse = (a: number, b: number) => (higher ? a < b : a > b); // a is worse than b
  // stop: at or worse than the stop line · scale: at or better than the scale line · change: worse than the change line
  if (stop != null && (value === stop || worse(value, stop))) return { suggestion: 'stop', reason: 'KPI is at or past the stop threshold.' };
  if (scale != null && (value === scale || worse(scale, value))) return { suggestion: 'scale', reason: 'KPI reached the scale threshold.' };
  if (change != null && worse(value, change)) return { suggestion: 'change', reason: 'KPI is worse than the change threshold.' };
  return { suggestion: 'keep running', reason: 'KPI is between the thresholds.' };
}

/** Two placeholder bets: structure only, wording only — Part 1 of the strategy fills them in. No numbers. */
export function seedBets(now = new Date().toISOString()): Bet[] {
  const b = (n: number, kpi: BetKpiKey): Bet => ({
    id: uid('B'), name: `Bet ${n} — draft — Part 1 pending`, hypothesis: 'To be filled in from the Part 1 strategy deck.',
    owner: 'Growth lead', budget_inr: null, campaign_ids: [], kpi, kpi_target: null, holdout: 'To be defined.', expected_lift: 'To be defined (assumption).',
    thresholds: { scale: null, change: null, stop: null }, status: 'draft', notes: '', created_at: now, label: 'Sample',
  });
  return [b(1, 'show_up_rate'), b(2, 'cost_per_visitor')];
}

export function validateBet(b: Bet): string[] {
  const out: string[] = [];
  if (!b.name.trim()) out.push('A bet needs a name.');
  if (!BET_KPIS.some(k => k.key === b.kpi)) out.push('Pick a KPI from the list.');
  for (const [k, v] of Object.entries({ budget: b.budget_inr, target: b.kpi_target, ...b.thresholds }))
    if (v != null && !Number.isFinite(v)) out.push(`${k} must be a number.`);
  if (b.budget_inr != null && b.budget_inr < 0) out.push('Budget cannot be negative.');
  return out;
}
