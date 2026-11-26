// Diagnose screen helpers: the bottleneck strip and "insight → task" drafts (no AI involved).
import { addDays } from './data';
import type { Flag, Leak } from './insights';
import type { Snapshot } from './metrics';
import type { TaskDraft } from './workspace';

export interface BottleneckStep { from: string; to: string; rate: number | null; observable: boolean; weakest: boolean; note: string }

/** Conversion rate at each step of the nested people funnel; the weakest observable step is highlighted. */
export function bottleneckStrip(s: Snapshot): BottleneckStep[] {
  const F = s.totals.funnel;
  const pre = s.phase === 'pre-event';
  const r = (a: number, b: number) => (b > 0 ? a / b : null);
  const steps: Omit<BottleneckStep, 'weakest'>[] = [
    { from: 'Identified', to: 'Registered', rate: r(F.registered, F.identified), observable: true, note: 'completed a registration' },
    { from: 'Registered', to: 'Confirmed', rate: r(F.confirmed, F.registered), observable: true, note: 'status confirmed at the date' },
    { from: 'Confirmed', to: 'Reached the gate', rate: pre ? null : r(F.reachedGate, F.confirmed), observable: !pre, note: pre ? 'not observable before the event' : 'any check-in record' },
    { from: 'Reached the gate', to: 'Admitted', rate: pre ? null : r(F.admitted, F.reachedGate), observable: !pre, note: pre ? 'not observable before the event' : 'admitted + verified' },
  ];
  const rated = steps.filter(x => x.observable && x.rate != null);
  const min = rated.length ? Math.min(...rated.map(x => x.rate!)) : null;
  return steps.map(x => ({ ...x, weakest: min != null && x.rate === min && x.observable }));
}

const ownerOf = (s: Snapshot, campaignId: string | null, fallback: string) =>
  (campaignId && s.campaigns.find(c => c.campaign_id === campaignId)?.owner_name) || fallback;

/** Pre-filled task for a leak: owner = owner of the campaign with most affected people, deadline = as-of + 7 days. */
export function taskDraftFromLeak(leak: Leak, s: Snapshot, me: string): TaskDraft {
  const campaign = leak.topCampaignId;
  return {
    title: `${leak.label}${campaign ? ` — ${s.campaigns.find(c => c.campaign_id === campaign)?.campaign_name ?? campaign}` : ''}`,
    description: leak.suggestedAction,
    campaign_id: campaign,
    owner: ownerOf(s, campaign, me),
    due: addDays(s.asOf, 7),
    status: 'todo', priority: leak.count > 0 ? 'P1' : 'P2',
    kpi: `${leak.label}: people affected (${leak.stage})`,
    kpi_target: null,
    evidence: `${leak.count} people as of ${s.asOf}. ${leak.why}`,
  };
}

const FLAG_KPI: Record<string, string> = {
  'show-up bottleneck': 'show-up rate (registered visitors ÷ registrations)',
  'conversion bottleneck': 'identified → registered rate',
  'momentum drop': 'registrations per week',
  'inefficient spend': 'cost per outcome vs blended benchmark',
  'budget pacing': 'share of budget used vs share of calendar elapsed',
  'goal gap': 'verified visitors vs goal',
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
    evidence: flag.evidence,
  };
}
