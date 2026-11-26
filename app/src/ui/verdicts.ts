// Verdict sentences and card titles, COMPUTED from the active snapshot (Rule #1: no number or name is written in).
// Presentation only — these read engine results, they compute no new metric.

import type { BottleneckStep } from '../engine/diagnosis';
import type { Flag, Leak, Recommendation, SignalLift } from '../engine/insights';
import type { CampaignMetrics, Snapshot } from '../engine/metrics';
import type { TargetProgress } from '../engine/overview';
import { fmt } from './format';

const n = (v: number) => fmt(v);
/** Plain-language name of a funnel step, by the stage it leads to. */
export const STEP_NAME: Record<string, string> = { Registered: 'registration', Confirmed: 'confirmation', 'Reached the gate': 'show-up', Admitted: 'entry at the gate' };
export const stepName = (b: Pick<BottleneckStep, 'to'>) => STEP_NAME[b.to] ?? b.to.toLowerCase();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** The top (most recoverable) step, if any. */
export const topStep = (strip: BottleneckStep[]) => strip.find(b => b.top) ?? null;

/** "Missed the visitor goal by 150 (2,050 of 2,200)." — and pre-event, the projection (an assumption). */
export function goalClause(s: Snapshot, visitors: TargetProgress | undefined): string {
  const p = s.projection;
  if (!visitors || visitors.target == null) return `${n(s.phase === 'pre-event' ? p.projectedVisitors : s.totals.visitors)} ${s.phase === 'pre-event' ? 'visitors projected' : 'verified visitors'}; no visitor goal in force.`;
  const goal = n(visitors.target);
  if (s.phase === 'pre-event') {
    const ok = p.projectedVisitors >= visitors.target;
    return `${ok ? 'On track for' : 'Behind'} the visitor goal on projection (assumption): ${n(p.projectedVisitors)} of ${goal}.`;
  }
  const gap = visitors.gap ?? 0;
  switch (visitors.status) {
    case 'met': return `Hit the visitor goal: ${n(visitors.actual)} of ${goal}${gap < 0 ? ` (+${n(-gap)})` : ''}.`;
    case 'missed': return `Missed the visitor goal by ${n(gap)} (${n(visitors.actual)} of ${goal}).`;
    case 'on track': return `On track for the visitor goal: ${n(visitors.actual)} of ${goal} so far.`;
    default: return `Behind the visitor goal: ${n(visitors.actual)} of ${goal} so far.`;
  }
}

export function overviewVerdict(s: Snapshot, progress: TargetProgress[], strip: BottleneckStep[]): string {
  const goal = goalClause(s, progress.find(p => p.key === 'visitors'));
  const t = topStep(strip);
  if (!t) return goal;
  const lost = t.entering - t.exiting;
  return `${goal} The biggest fixable leak is ${stepName(t)}: ${n(lost)} people lost.`;
}

/** Funnel card title: which step to fix first (largest recoverable +N). */
export const funnelTitle = (strip: BottleneckStep[]) => {
  const t = topStep(strip);
  return t ? `${cap(stepName(t))} is the biggest fixable leak` : 'No step can be compared with a best campaign yet';
};

/** Cost per outcome vs the decision benchmark, per campaign. */
export function costRatios(s: Snapshot): { c: CampaignMetrics; cost: number; ratio: number }[] {
  const pre = s.phase === 'pre-event';
  const bench = pre ? s.blended.cpr : s.blended.cpv;
  if (bench == null || !(bench > 0)) return [];
  return s.campaigns.map(c => ({ c, cost: (pre ? c.cpr : c.cpv) as number })).filter(x => x.cost != null && Number.isFinite(x.cost)).map(x => ({ ...x, ratio: x.cost / bench }));
}

export function moneyTitle(s: Snapshot): string {
  const r = costRatios(s).sort((a, b) => b.ratio - a.ratio);
  if (r.length < 2) return 'Spend by campaign (no cost benchmark yet)';
  const hi = r[0], lo = r[r.length - 1];
  return `${hi.c.campaign_name} costs ${hi.ratio.toFixed(1)}× the benchmark; ${lo.c.campaign_name} ${lo.ratio.toFixed(1)}×`;
}

export function channelsVerdict(s: Snapshot, recs: Recommendation[]): string {
  const count = (d: string) => recs.filter(r => r.decision === d).length;
  const parts = [`${count('SCALE')} to scale`, `${count('FIX')} to fix`, `${count('STOP')} to stop`];
  const k = count('KEEP');
  const head = `Campaigns: ${parts.join(', ')}${k ? `, ${k} to keep` : ''}.`;
  const hi = costRatios(s).sort((a, b) => b.ratio - a.ratio)[0];
  return hi ? `${head} ${hi.c.campaign_name} costs ${hi.ratio.toFixed(1)}× the benchmark.` : head;
}

export function diagnoseVerdict(strip: BottleneckStep[]): string {
  const t = topStep(strip);
  if (!t || t.recoverable == null) return 'No funnel step can be compared with a best campaign yet.';
  return `Fix ${stepName(t)} first: up to +${n(Math.round(t.recoverable))} visitors if it matched ${t.best?.campaign_name ?? 'the best campaign'} (upper bound, assumption).`;
}

export const leaksTitle = (leaks: Leak[]) => {
  const top = [...leaks].sort((a, b) => b.count - a.count)[0];
  return top && top.count > 0 ? `${top.label}: the largest leak, ${n(top.count)} people` : 'No people lost between stages yet';
};

export function flagsTitle(flags: Flag[]): string {
  const high = flags.filter(f => f.severity === 'high');
  const camps = new Set(high.map(f => f.campaign_name));
  return high.length ? `${high.length} high-severity flag${high.length === 1 ? '' : 's'} across ${camps.size} ${camps.size === 1 ? 'area' : 'areas'}` : flags.length ? `${flags.length} flag${flags.length === 1 ? '' : 's'}, none high severity` : 'No flags at this date';
}

/** "Brochure downloads and questions predict show-up; emails don't." — from the verdicts, nothing written in. */
export function signalsSummary(lifts: SignalLift[]): string {
  const testable = lifts.filter(l => l.verdict !== 'not testable');
  if (!testable.length) return 'Show-up signals are not measurable at this date.';
  const yes = testable.filter(l => l.verdict === 'predicts show-up').map(l => l.signal);
  const no = testable.filter(l => l.verdict === 'no predictive value').map(l => l.signal);
  const list = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} more`);
  if (yes.length && no.length) return `${cap(list(yes))} predict${yes.length === 1 ? 's' : ''} show-up; ${list(no)} ${no.length === 1 ? 'does' : 'do'} not.`;
  if (yes.length) return `${cap(list(yes))} predict${yes.length === 1 ? 's' : ''} show-up.`;
  if (no.length) return `No signal predicts show-up; ${list(no)} ${no.length === 1 ? 'shows' : 'show'} no effect.`;
  return 'Too few people on one side to judge any signal yet.';
}
