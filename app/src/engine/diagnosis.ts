// Diagnose screen helpers: the bottleneck strip and "insight → task" drafts (no AI involved).
import { LEAK_ACTION } from './plain';
import { addDays } from './data';
import type { Flag, Leak } from './insights';
import type { Snapshot } from './metrics';
import type { TaskDraft } from './workspace';

export interface BottleneckStep {
  from: string; to: string;
  /** people entering the step and passing it (whole funnel) */
  entering: number; exiting: number;
  rate: number | null;
  /** best campaign at this step among campaigns with ≥ bottleneckMinPeople entering it */
  best: { campaign_id: string; campaign_name: string; rate: number; entering: number } | null;
  /** best rate − overall rate (≥ 0); null when no campaign qualifies */
  gap: number | null;
  /** conversion from passing this step to admitted (measured; before the event it uses the expected show-up ASSUMPTION) */
  downstream: number | null;
  downstreamAssumed: boolean;
  /** extra admitted visitors if this step converted at the best campaign's rate = entering × gap × downstream.
   * An upper bound for this step alone; the values of different steps are NOT additive. */
  recoverable: number | null;
  /** the step with the largest recoverable visitors (highlighted) */
  top: boolean;
  /** lowest raw rate (kept for reference; the ranking uses `recoverable`) */
  weakest: boolean;
  note: string;
}

type StageKey = 'identified' | 'registered' | 'confirmed' | 'reachedGate' | 'admitted';
const STEPS: [StageKey, StageKey, string, string, string][] = [
  ['identified', 'registered', 'Gave details', 'Registered', 'completed a registration'],
  ['registered', 'confirmed', 'Registered', 'Confirmed', 'confirmed their spot at the date'],
  ['confirmed', 'reachedGate', 'Confirmed', 'Came', 'any check-in record at the gate'],
  ['reachedGate', 'admitted', 'Came', 'Let in', 'let in with the ticket verified'],
];

/** Nested-funnel steps ranked by RECOVERABLE VISITORS, not raw rate. Before the event, post-event steps are excluded. */
export function bottleneckStrip(s: Snapshot): BottleneckStep[] {
  const F = s.totals.funnel, A = s.assumptions;
  const pre = s.phase === 'pre-event';
  const r = (a: number, b: number) => (b > 0 ? a / b : null);
  const steps = (pre ? STEPS.slice(0, 2) : STEPS).map(([a, b, from, to, note]) => {
    const entering = F[a], exiting = F[b];
    const rate = r(exiting, entering);
    let best: BottleneckStep['best'] = null;
    for (const c of s.campaigns) {
      const e = c.funnel[a];
      if (e < A.bottleneckMinPeople) continue;
      const cr = c.funnel[b] / e;
      if (!best || cr > best.rate) best = { campaign_id: c.campaign_id, campaign_name: c.campaign_name, rate: cr, entering: e };
    }
    const gap = best && rate != null ? Math.max(0, best.rate - rate) : null;
    // downstream: from passing this step to admitted
    let downstream: number | null; let downstreamAssumed = false;
    if (!pre) downstream = b === 'admitted' ? 1 : r(F.admitted, exiting);
    else { downstreamAssumed = true; downstream = (b === 'registered' ? (r(F.confirmed, F.registered) ?? 0) : 1) * A.expectedShowRate; }
    const recoverable = gap != null && downstream != null ? entering * gap * downstream : null;
    return { from, to, entering, exiting, rate, best, gap, downstream, downstreamAssumed, recoverable, top: false, weakest: false,
      note: `${note}${downstreamAssumed ? '; after this step, show-up uses the expected show-up assumption (the fest has not started)' : ''}` };
  });
  const withN = steps.filter(x => x.recoverable != null && x.recoverable > 0);
  const maxN = withN.length ? Math.max(...withN.map(x => x.recoverable!)) : null;
  const rated = steps.filter(x => x.rate != null);
  const minRate = rated.length ? Math.min(...rated.map(x => x.rate!)) : null;
  return steps.map(x => ({ ...x, top: maxN != null && x.recoverable === maxN, weakest: minRate != null && x.rate === minRate }));
}

export const BOTTLENECK_NOTE = 'Could gain = people entering the step × (best channel rate − overall rate) × conversion from that step to let in. An estimate for that step alone; the steps can\'t be added up.';

const ownerOf = (s: Snapshot, campaignId: string | null, fallback: string) =>
  (campaignId && s.campaigns.find(c => c.campaign_id === campaignId)?.owner_name) || fallback;

/** Pre-filled task for a leak: owner = owner of the campaign with most affected people, deadline = as-of + 7 days. */
export function taskDraftFromLeak(leak: Leak, s: Snapshot, me: string): TaskDraft {
  const campaign = leak.topCampaignId;
  return {
    // a plain action (the campaign is its own field; counts and the why go to the evidence)
    title: LEAK_ACTION[leak.key] ?? leak.label,
    description: leak.suggestedAction,
    campaign_id: campaign,
    owner: ownerOf(s, campaign, me),
    due: addDays(s.asOf, 7),
    status: 'todo', priority: leak.count > 0 ? 'P1' : 'P2',
    kpi: `${leak.label}: people affected (${leak.stage})`,
    kpi_target: null,
    kpi_metric: { metric: `leak:${leak.key}`, campaign_id: campaign },
    evidence: `${leak.count} people as of ${s.asOf}. ${leak.why}`,
  };
}

/** the live KPI a flag's task moves (engine/taskKpi.ts) */
const FLAG_METRIC: Record<string, (s: Snapshot) => string> = {
  'show-up bottleneck': () => 'show_up_rate', 'conversion bottleneck': () => 'reg_rate',
  'inefficient spend': s => (s.phase === 'pre-event' ? 'cost_per_registration' : 'cost_per_visitor'), 'momentum drop': () => 'registrations', 'goal gap': () => 'visitors',
};
const FLAG_KPI: Record<string, string> = {
  'show-up bottleneck': 'show-up (confirmed who reached the gate ÷ confirmed)',
  'conversion bottleneck': 'gave details → registered rate',
  'momentum drop': 'registrations per week',
  'inefficient spend': 'cost per outcome vs the average across paid campaigns',
  'budget pacing': 'share of budget used vs share of calendar elapsed',
  'goal gap': 'visitors vs goal',
  'no spend recorded': 'spend recorded for this campaign',
};

/** Pre-filled task for a flag: owner = the campaign's owner (or you, for all-campaign flags), deadline = as-of + 7 days. */
export function taskDraftFromFlag(flag: Flag, s: Snapshot, me: string): TaskDraft {
  return {
    title: flag.message.replace(/\.$/, ''),
    description: `Act on: ${flag.message} Evidence: ${flag.evidence}`,
    campaign_id: flag.campaign_id,
    owner: ownerOf(s, flag.campaign_id, me),
    due: addDays(s.asOf, 7),
    status: 'todo', priority: flag.severity === 'high' ? 'P0' : flag.severity === 'medium' ? 'P1' : 'P2',
    kpi: FLAG_KPI[flag.kind] ?? flag.kind,
    kpi_target: null,
    kpi_metric: FLAG_METRIC[flag.kind] ? { metric: FLAG_METRIC[flag.kind](s), campaign_id: flag.campaign_id } : null,
    evidence: flag.evidence,
  };
}
