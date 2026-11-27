// Verdict sentences and card titles, COMPUTED from the active snapshot (Rule #1: no number or name is written in).
// Presentation only — these read engine results, they compute no new metric.

import type { BottleneckStep } from '../engine/diagnosis';
import type { Flag, Leak, Recommendation, SignalLift } from '../engine/insights';
import type { CampaignMetrics, Snapshot } from '../engine/metrics';
import type { TargetProgress } from '../engine/overview';
import { fmt } from './format';

const n = (v: number) => fmt(v);
/** Plain-language name of a funnel step, by the stage it leads to. */
export const STEP_NAME: Record<string, string> = { Registered: 'registration', Confirmed: 'confirmation', Came: 'show-up', 'Let in': 'entry at the gate' };
/** "get more confirmed people to actually come" — what winning a step means, in plain words */
export const STEP_WIN: Record<string, string> = { Registered: 'get more people who gave details to register', Confirmed: 'get more registrants to confirm their spot', Came: 'get confirmed people to actually come', 'Let in': 'let more people in at the gate' };
/** "515 confirmed people didn't come" */
export const STEP_LOSS: Record<string, (n: string) => string> = {
  Registered: n => `${n} people who gave details didn't register`, Confirmed: n => `${n} registrants didn't confirm`,
  Came: n => `${n} confirmed people didn't come`, 'Let in': n => `${n} people who came weren't let in`,
};
export const stepName = (b: Pick<BottleneckStep, 'to'>) => STEP_NAME[b.to] ?? b.to.toLowerCase();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** The top (most recoverable) step, if any. */
export const topStep = (strip: BottleneckStep[]) => strip.find(b => b.top) ?? null;

/** "Missed the visitor goal by 150 (2,050 of 2,200)." — and pre-event, the projection (an assumption). */
export function goalClause(s: Snapshot, visitors: TargetProgress | undefined): string {
  const p = s.projection;
  // the tiles show actual vs goal; the verdict states only the conclusion (no fact repeated on the screen)
  if (!visitors || visitors.target == null) return 'No visitor goal in force.';
  if (s.phase === 'pre-event') return `${p.projectedVisitors >= visitors.target ? 'On track for' : 'Behind'} the visitor goal on projection.`;
  const gap = visitors.gap ?? 0;
  switch (visitors.status) {
    case 'met': return 'Hit the visitor goal.';
    case 'missed': return `Missed the visitor goal by ${n(gap)}.`;
    case 'on track': return 'On track for the visitor goal.';
    default: return `Behind the visitor goal by ${n(gap)} so far.`;
  }
}

export function overviewVerdict(s: Snapshot, progress: TargetProgress[], strip: BottleneckStep[]): string {
  const goal = goalClause(s, progress.find(p => p.key === 'visitors'));
  const t = topStep(strip);
  if (!t) return goal;
  return `${goal} Biggest win: ${STEP_WIN[t.to] ?? stepName(t)}.`;
}

/** Funnel card title: which step to fix first (largest recoverable +N). */
export const funnelTitle = (strip: BottleneckStep[]) => {
  const t = topStep(strip);
  if (!t) return 'No step can be compared with a best channel yet';
  return `Biggest win: ${STEP_WIN[t.to] ?? stepName(t)}${t.recoverable != null ? ` (+${n(Math.round(t.recoverable))})` : ''}`;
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
  if (r.length < 2) return 'Spend by campaign (no average cost yet)';
  const hi = r[0];
  return `${hi.c.campaign_name} costs ${hi.ratio.toFixed(1)}× the average`;
}

export function channelsVerdict(s: Snapshot, recs: Recommendation[]): string {
  const count = (d: string) => recs.filter(r => r.decision === d).length;
  // biggest group first, zero counts left out; the most expensive campaign is the chart's title on the same screen
  void s;
  const parts = ([['SCALE', 'to invest more in'], ['KEEP', 'to keep'], ['FIX', 'to fix'], ['STOP', 'to stop']] as const)
    .map(([d, w], i) => ({ n: count(d), w, i })).filter(x => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i);
  return parts.length ? `Campaigns: ${parts.map(x => `${x.n} ${x.w}`).join(', ')}.` : 'No campaigns at this date.';
}

export function diagnoseVerdict(strip: BottleneckStep[]): string {
  const t = topStep(strip);
  if (!t || t.recoverable == null) return 'No funnel step can be compared with a best channel yet.';
  return `Biggest win: ${STEP_WIN[t.to] ?? stepName(t)} (+${n(Math.round(t.recoverable))} visitors).`;
}

export const leaksTitle = (leaks: Leak[]) => {
  const top = [...leaks].sort((a, b) => b.count - a.count)[0];
  return top && top.count > 0 ? `Where we lose people: most at "${top.label}" (${n(top.count)})` : 'Where we lose people: nobody lost between stages yet';
};

export function flagsTitle(flags: Flag[]): string {
  const high = flags.filter(f => f.severity === 'high');
  const camps = new Set(high.map(f => f.campaign_name));
  return high.length ? `${high.length} high-severity flag${high.length === 1 ? '' : 's'} across ${camps.size} ${camps.size === 1 ? 'area' : 'areas'}` : flags.length ? `${flags.length} flag${flags.length === 1 ? '' : 's'}, none high severity` : 'No flags at this date';
}

/** "Brochure downloads and questions predict show-up; emails don't." — from the verdicts, nothing written in. */
export function signalsSummary(lifts: SignalLift[]): string {
  const testable = lifts.filter(l => l.verdict !== 'not testable');
  if (!testable.length) return 'Which signals predict who comes can\'t be measured at this date.';
  const yes = testable.filter(l => l.verdict === 'predicts show-up').map(l => l.signal);
  const no = testable.filter(l => l.verdict === 'no predictive value').map(l => l.signal);
  const list = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} more`);
  if (yes.length && no.length) return `${cap(list(yes))} predict${yes.length === 1 ? 's' : ''} who comes; ${list(no)} ${no.length === 1 ? 'does' : 'do'} not.`;
  if (yes.length) return `${cap(list(yes))} predict${yes.length === 1 ? 's' : ''} who comes.`;
  if (no.length) return `No signal predicts who comes; ${list(no)} ${no.length === 1 ? 'shows' : 'show'} no effect.`;
  return 'Too few people on one side to judge any signal yet.';
}

/** The Overview actions card title: before / during the fest "Do this week"; after it, the same computed actions are
 * changes for the next edition. */
export function actionsTitle(phase: Snapshot['phase'], n: number): string {
  const post = phase === 'post-event';
  if (!n) return post ? 'Nothing to fix for next edition' : 'Nothing to act on this week';
  return post ? `Fix for next edition: ${n} change${n === 1 ? '' : 's'}` : `Do this week: ${n} action${n === 1 ? '' : 's'}`;
}

/** The one collapsed line at the bottom of Diagnose: "What predicts turning up: brochure downloads, questions". */
export function signalsLine(lifts: SignalLift[]): string {
  const testable = lifts.filter(l => l.verdict !== 'not testable');
  if (!testable.length) return 'What predicts turning up can\'t be measured yet';
  const yes = testable.filter(l => l.verdict === 'predicts show-up').map(l => l.signal.toLowerCase());
  if (!yes.length) return 'No signal predicts turning up in this data';
  return `What predicts turning up: ${yes.length <= 3 ? yes.join(', ') : `${yes.slice(0, 3).join(', ')} and ${yes.length - 3} more`}`;
}
