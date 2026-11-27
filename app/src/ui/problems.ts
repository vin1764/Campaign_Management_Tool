// "Problems to act on" (Diagnose): ONE ranked list that merges leaks and flags describing the same problem.
// Presentation only: every count, rate and estimate comes from leaks(), diagnose() and bottleneckStrip().
//
// Merge rules (computed, nothing written in):
//  - a flag about a funnel step (show-up, registration) joins the leak at that step with the most people, so the
//    per-campaign show-up flags and the no-show leak become one problem; with no leak at that step, the flags of one
//    kind form one problem;
//  - other flags (cost, budget pace, momentum, no spend) are merged per kind across campaigns;
//  - the goal-gap flag is an outcome, not a cause: it stays in the verdict and on the Overview.
// Ranking follows the funnel card and the verdict: first the problems at the biggest-win step, then high-severity
// problems outside the funnel (cost), then the other steps by their Could gain, then the rest by severity; within a
// step, by people affected.
import type { BottleneckStep } from '../engine/diagnosis';
import { taskDraftFromFlag, taskDraftFromLeak } from '../engine/diagnosis';
import type { Flag, Leak } from '../engine/insights';
import type { Snapshot } from '../engine/metrics';
import type { TaskDraft } from '../engine/workspace';
import { fmt } from './format';
import { LEAK_ACTION, STEP_ACTION } from './glossary';
import { costRatios } from './verdicts';

export type Severity = 'high' | 'medium' | 'info';
export interface Problem {
  key: string;
  severity: Severity;
  /** one plain line with the count, ≤ 60 characters */
  title: string;
  /** muted line: where it is concentrated */
  where: string;
  /** Could gain (visitors, estimate) — this problem's share of its step's estimate; null when not comparable */
  couldGain: number | null;
  people: number;
  /** step name ("Confirmed → Came") when the problem sits on a funnel step */
  step: string | null;
  leak: Leak | null;
  flags: Flag[];
  draft: TaskDraft;
}

const n = (v: number) => fmt(v);
const RANK: Record<Severity, number> = { high: 0, medium: 1, info: 2 };
const STEP_OF_FLAG: Record<string, string> = { 'show-up bottleneck': 'Confirmed → Came', 'conversion bottleneck': 'Gave details → Registered' };
const LEAK_TITLE: Record<string, (k: string) => string> = {
  confirmed_no_show: k => `${k} confirmed people didn't come`,
  form_abandon: k => `${k} people started registering, never finished`,
  waitlist_stuck: k => `${k} people stuck on the waitlist`,
  interested_stale: k => `${k} registrants never confirmed their spot`,
  cancelled: k => `${k} people cancelled their registration`,
  gate_failure: k => `${k} people at the gate weren't let in`,
  no_intent_confirmed: k => `${k} confirmed people show no sign of coming`,
};
const clip = (s: string, max = 60) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);
const list = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} more`);
const maxSev = (xs: Severity[], fallback: Severity): Severity => (xs.length ? xs.reduce((a, b) => (RANK[b] < RANK[a] ? b : a)) : fallback);

/** "Most in Paid Social (240) and Creator Partners (115)" — the campaigns holding most of the people. */
function whereFrom(byCampaign: Record<string, number>, total: number): string {
  const top = Object.entries(byCampaign).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!top.length) return total ? 'Not attributed to a campaign' : 'Nobody at this date';
  if (top.length === 1) return `All in ${top[0][0]}`;
  return clip(`Most in ${top[0][0]} (${n(top[0][1])}) and ${top[1][0]} (${n(top[1][1])})`, 70);
}

export function problems(s: Snapshot, strip: BottleneckStep[], leaks: Leak[], flags: Flag[], me: string): Problem[] {
  const stepOf = new Map(strip.map(b => [`${b.from} → ${b.to}`, b]));
  const top = strip.find(b => b.top) ?? null;
  const lostAt = (step: string) => { const b = stepOf.get(step); return b ? b.entering - b.exiting : 0; };
  const gainShare = (step: string, people: number) => {
    const b = stepOf.get(step); const lost = lostAt(step);
    if (!b || b.recoverable == null || !(lost > 0)) return null;
    return Math.min(b.recoverable, b.recoverable * (people / lost));
  };
  const live = leaks.filter(l => l.count > 0);
  // the leak each step-flag joins: the one at that step with the most people
  const host = new Map<string, Leak>();
  for (const l of live) { const h = host.get(l.stage); if (!h || l.count > h.count) host.set(l.stage, l); }
  const out: Problem[] = [];
  const joined = new Map<string, Flag[]>();
  const rest = new Map<string, Flag[]>();
  for (const f of flags) {
    if (f.kind === 'goal gap') continue;
    const step = STEP_OF_FLAG[f.kind];
    const target = step && host.get(step) ? host.get(step)!.key : null;
    const m = target ? joined : rest; const k = target ?? f.kind;
    if (!m.has(k)) m.set(k, []); m.get(k)!.push(f);
  }

  for (const l of live) {
    const fs = joined.get(l.key) ?? [];
    const onTop = top != null && `${top.from} → ${top.to}` === l.stage;
    out.push({
      key: `leak:${l.key}`,
      severity: maxSev([...fs.map(f => f.severity), onTop ? 'high' : 'medium'], 'medium'),
      title: clip((LEAK_TITLE[l.key] ?? (k => `${k} · ${l.label}`))(n(l.count))),
      where: whereFrom(l.byCampaign, l.count),
      couldGain: gainShare(l.stage, l.count), people: l.count, step: l.stage, leak: l, flags: fs,
      draft: { ...taskDraftFromLeak(l, s, me), title: LEAK_ACTION[l.key] ?? clip(l.label) },
    });
  }

  const ratios = new Map(costRatios(s).map(r => [r.c.campaign_id, r.ratio]));
  for (const [kind, fs] of rest) {
    const names = [...new Set(fs.map(f => f.campaign_name))];
    let title: string; let where: string; let action: string | null = null;
    if (kind === 'inefficient spend') {
      const rs = fs.map(f => ({ name: f.campaign_name, r: f.campaign_id ? ratios.get(f.campaign_id) : undefined })).filter(x => x.r != null).sort((a, b) => b.r! - a.r!);
      title = rs.length === 1 ? `${rs[0].name} costs ${rs[0].r!.toFixed(1)}× the average` : `${names.length} campaigns cost far more per visitor`;
      action = names.length === 1 ? `Cut the cost of ${names[0]}` : `Cut the cost of ${list(names)}`;
      where = rs.length > 1 ? clip(rs.map(x => `${x.name} ${x.r!.toFixed(1)}×`).join(' · '), 70) : 'Compared with the average cost across paid campaigns';
    } else if (STEP_OF_FLAG[kind]) {
      title = kind === 'show-up bottleneck' ? `Low show-up at ${names.length} campaign${names.length === 1 ? '' : 's'}` : `Few who gave details register at ${names.length} campaign${names.length === 1 ? '' : 's'}`;
      where = clip(list(names), 70); action = STEP_ACTION[kind === 'show-up bottleneck' ? 'Came' : 'Registered'];
    } else if (kind === 'budget pacing') {
      title = names.length === 1 ? `${names[0]} is off its budget pace` : `${names.length} campaigns off their budget pace`; where = clip(list(names), 70);
    } else if (kind === 'momentum drop') {
      title = names.length === 1 ? `Registrations slowing at ${names[0]}` : `Registrations slowing at ${names.length} campaigns`; where = clip(list(names), 70);
    } else if (kind === 'no spend recorded') {
      title = names.length === 1 ? `${names[0]} has no spend recorded` : `${names.length} campaigns have no spend recorded`; where = 'Cost per visitor can\'t be computed for them';
    } else {
      title = fs.length === 1 ? fs[0].message.replace(/\.$/, '') : `${fs.length} × ${kind}`; where = clip(list(names), 70);
    }
    out.push({
      key: `flag:${kind}`, severity: maxSev(fs.map(f => f.severity), 'info'), title: clip(title), where,
      couldGain: STEP_OF_FLAG[kind] ? gainShare(STEP_OF_FLAG[kind], lostAt(STEP_OF_FLAG[kind])) : null,
      people: 0, step: STEP_OF_FLAG[kind] ?? null, leak: null, flags: fs, draft: { ...taskDraftFromFlag(fs[0], s, me), title: clip(action ?? title) },
    });
  }

  const topStep = top ? `${top.from} → ${top.to}` : null;
  const stepGain = (p: Problem) => (p.step ? stepOf.get(p.step)?.recoverable ?? -1 : -1);
  const tier = (p: Problem) => (p.step && p.step === topStep ? 0 : !p.step && p.severity === 'high' ? 1 : p.step ? 2 : 3);
  return out.sort((a, b) => tier(a) - tier(b) || stepGain(b) - stepGain(a) || RANK[a.severity] - RANK[b.severity] || b.people - a.people);
}
