// Derived views for the Overview and Channels screens. Pure functions over a Snapshot — every value is computed
// from the active dataset as of the snapshot date; nothing here knows any particular dataset.

import { daysBetween, istDate } from './data';
import { withDefaults, type Assumptions, type Persona } from './config';
import type { CampaignMetrics, Snapshot } from './metrics';

const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const cost = (spend: number, n: number): number | null => (spend > 0 ? div(spend, n) : null);

// ---------------------------------------------------------------- targets
export type ProgressKey = 'identified' | 'registered' | 'visitors';
export interface TargetProgress {
  key: ProgressKey; label: string;
  actual: number; target: number | null;
  /** target − actual; ≤ 0 means met */
  gap: number | null;
  share: number | null;
  /** the date the goal is judged on: event start (identified, registrations) or last event day (visitors) */
  deadline: string | null;
  /** days of accrual left after the as-of date: days to event start, or event days after the as-of date for visitors */
  daysLeft: number;
  /** per day still needed to hit the target by the deadline; 0 when met; null when the deadline has passed or no target */
  requiredPerDay: number | null;
  /** recent actual pace (trailing window average per day), null when not observable (e.g. visitors before the event) */
  currentPerDay: number | null;
  status: 'met' | 'on track' | 'behind' | 'missed' | 'no target';
  /** counted after the goal's deadline and therefore NOT in `actual` (e.g. walk-ins identified at the gate) */
  afterDeadline: number;
  afterDeadlineWalkIns: number;
  /** before the event: projected value for the visitors goal (an assumption-based projection) */
  projected: number | null;
}

export function targetProgress(s: Snapshot): TargetProgress[] {
  const t = s.targets, days = s.eventDays, A = s.assumptions;
  const evStart = days[0] ?? istDate(s.event.event_starts_at), evEnd = days[days.length - 1] ?? istDate(s.event.event_ends_at);
  const win = s.series.slice(-Math.max(1, Math.round(A.paceWindowDays)));
  const avg = (f: (p: Snapshot['series'][number]) => number) => (win.length ? win.reduce((a, p) => a + f(p), 0) / win.length : null);
  const preDays = Math.max(0, daysBetween(s.asOf, evStart));
  const eventDaysLeft = days.filter(d => d > s.asOf).length;
  const D = s.totals.byDeadline;
  const row = (key: ProgressKey, label: string, actual: number, target: number | null, deadline: string, daysLeft: number, current: number | null,
    after = 0, afterWalkIns = 0, projected: number | null = null): TargetProgress => {
    const base = { key, label, actual, deadline, daysLeft, currentPerDay: current, afterDeadline: after, afterDeadlineWalkIns: afterWalkIns, projected };
    if (target == null) return { ...base, target: null, gap: null, share: null, requiredPerDay: null, status: 'no target' };
    const gap = target - actual;
    if (projected != null) // before the event, the visitors goal is judged on the projection (an assumption), not on a daily pace
      return { ...base, target, gap, share: div(actual, target), requiredPerDay: null, currentPerDay: null, status: projected >= target ? 'on track' : 'behind' };
    const required = gap <= 0 ? 0 : daysLeft > 0 ? gap / daysLeft : null;
    const status: TargetProgress['status'] = gap <= 0 ? 'met' : daysLeft <= 0 ? 'missed' : current != null && required != null && current >= required ? 'on track' : 'behind';
    return { ...base, target, gap, share: div(actual, target), requiredPerDay: required, status };
  };
  const pre = s.phase === 'pre-event';
  return [
    row('visitors', 'Visitors', s.totals.visitors, t?.unique_external_visitors_goal ?? null, evEnd, eventDaysLeft,
      pre ? null : avg(p => p.visitors), 0, 0, pre ? s.projection.projectedVisitors : null),
    // goals with a deadline count only what happened before it (the event opening); later arrivals are reported separately
    row('registered', 'Registrations', D.registeredBefore, t?.registration_goal ?? null, evStart, preDays, avg(p => p.newRegs), D.registeredAfter),
    row('identified', 'Gave contact details', D.identifiedBefore, t?.identified_external_people_goal ?? null, evStart, preDays, avg(p => p.newIdentified), D.identifiedAfter, D.identifiedAfterWalkIns),
  ];
}

export interface TargetVersion {
  version: string; effective: string; inForce: boolean;
  values: { identified: number; registrations: number; visitors: number; budget: number };
  /** what changed versus the previous version */
  changes: { field: string; from: number; to: number }[];
}

/** Target versions known at the snapshot date (later versions are not shown — no leakage), with what changed. */
export function targetVersions(s: Snapshot): TargetVersion[] {
  const known = s.targetHistory.filter(t => istDate(t.effective_at) <= s.asOf);
  const F: [keyof TargetVersion['values'], keyof Snapshot['targetHistory'][number], string][] = [
    ['identified', 'identified_external_people_goal', 'identified goal'], ['registrations', 'registration_goal', 'registration goal'],
    ['visitors', 'unique_external_visitors_goal', 'visitor goal'], ['budget', 'marketing_budget_inr', 'budget'],
  ];
  return known.map((t, i) => {
    const prev = known[i - 1];
    return {
      version: String(t.target_version), effective: istDate(t.effective_at), inForce: s.targets?.target_version === t.target_version,
      values: Object.fromEntries(F.map(([k, f]) => [k, Number(t[f])])) as TargetVersion['values'],
      changes: prev ? F.filter(([, f]) => Number(prev[f]) !== Number(t[f])).map(([, f, label]) => ({ field: label, from: Number(prev[f]), to: Number(t[f]) })) : [],
    };
  });
}

// ---------------------------------------------------------------- funnel
export interface FunnelStep { key: string; label: string; value: number | null; unit: 'events' | 'people'; dropPct: number | null; note?: string }

/** Impressions → admitted. Marketing steps are anonymous EVENT counts; from "identified" on, steps are distinct PEOPLE
 * and strictly nested. Drop % is only computed between steps of the same unit. */
export function funnelSteps(s: Snapshot): FunnelStep[] {
  const T = s.totals, F = T.funnel;
  const raw: Omit<FunnelStep, 'dropPct'>[] = [
    { key: 'impressions', label: 'Impressions', value: T.impressions, unit: 'events' },
    { key: 'clicks', label: 'Clicks', value: T.clicks, unit: 'events' },
    { key: 'sessions', label: 'Landing-page sessions', value: T.sessions, unit: 'events' },
    { key: 'starts', label: 'Form starts', value: T.starts, unit: 'events' },
    { key: 'identified', label: 'Gave contact details', value: F.identified, unit: 'people', note: 'units change here: events are not people, so no drop % is shown. Walk-ins are not in the funnel; they are a side bucket.' },
    { key: 'registered', label: 'Registered', value: F.registered, unit: 'people' },
    { key: 'confirmed', label: 'Confirmed their spot', value: F.confirmed, unit: 'people' },
    { key: 'reachedGate', label: 'Came to the fest', value: F.reachedGate, unit: 'people', note: 'confirmed and any check-in record at the gate' },
    { key: 'admitted', label: 'Let in (ticket verified)', value: F.admitted, unit: 'people', note: 'confirmed, let in and ticket verified' },
  ];
  // before the event, stages after "confirmed" have not happened yet: no value, no drop % (not a 0 / 100 % drop)
  const pre = s.phase === 'pre-event';
  const notYet = `not yet — event starts ${s.eventDays[0] ?? ''}`;
  const steps: Omit<FunnelStep, 'dropPct'>[] = raw.map(st => (pre && (st.key === 'reachedGate' || st.key === 'admitted') ? { ...st, value: null, note: notYet } : st));
  return steps.map((st, i) => {
    const prev = steps[i - 1];
    const dropPct = prev && prev.unit === st.unit && prev.value != null && st.value != null && prev.value > 0 ? 1 - st.value / prev.value : null;
    return { ...st, dropPct };
  });
}

// ---------------------------------------------------------------- personas
export interface PersonaRow {
  persona: string; kind: 'persona' | 'walk-ins' | 'unmapped';
  channels: string[]; campaigns: { id: string; name: string }[];
  identified: number; registered: number | null; confirmed: number | null; admitted: number | null; visitors: number;
  spend: number; cpr: number | null; cpv: number | null;
  /** show-up: confirmed who reached the gate ÷ confirmed */
  showRate: number | null;
  /** attend: verified visitors ÷ identified */
  attendRate: number | null;
  reachedGate: number | null;
}

/** Which persona a channel belongs to (first match in the configured order), or null = unmapped. */
export function personaOfChannel(channel: string, personas: Persona[]): string | null {
  return personas.find(p => !p.walkIns && p.channels.includes(channel))?.name ?? null;
}

/** Group campaigns by persona via their channel id. Every campaign lands somewhere: a persona or "Unmapped".
 * The walk-ins persona collects verified visitors and identified people with no campaign. */
export function personaRollup(s: Snapshot, assumptions?: Partial<Assumptions>): { rows: PersonaRow[]; configuredButAbsent: string[] } {
  const A = withDefaults(assumptions ?? s.assumptions);
  const post = s.phase !== 'pre-event';
  const groups = new Map<string, CampaignMetrics[]>();
  for (const p of A.personas) if (!p.walkIns) groups.set(p.name, []);
  const unmapped: CampaignMetrics[] = [];
  for (const c of s.campaigns) {
    const name = personaOfChannel(String(c.channel), A.personas);
    if (name) groups.get(name)!.push(c); else unmapped.push(c);
  }
  const agg = (persona: string, kind: PersonaRow['kind'], cs: CampaignMetrics[], channels: string[]): PersonaRow => {
    const sum = (f: (c: CampaignMetrics) => number) => cs.reduce((a, c) => a + f(c), 0);
    const spend = sum(c => c.spend), registered = sum(c => c.registered), visitors = sum(c => c.visitors);
    return {
      persona, kind, channels, campaigns: cs.map(c => ({ id: c.campaign_id, name: c.campaign_name })),
      identified: sum(c => c.identified), registered, confirmed: sum(c => c.funnel.confirmed), admitted: sum(c => c.funnel.admitted), visitors,
      spend, cpr: cost(spend, registered), cpv: post ? cost(spend, visitors) : null,
      showRate: post ? div(sum(c => c.funnel.reachedGate), sum(c => c.funnel.confirmed)) : null,
      attendRate: post ? div(visitors, sum(c => c.identified)) : null,
      reachedGate: sum(c => c.funnel.reachedGate),
    };
  };
  const rows: PersonaRow[] = [];
  for (const p of A.personas) {
    if (p.walkIns) {
      rows.push({ persona: p.name, kind: 'walk-ins', channels: [], campaigns: [],
        identified: s.totals.identified - s.totals.identifiedAttributed, registered: null, confirmed: null, admitted: null,
        visitors: s.totals.unattributedVisitors, spend: 0, cpr: null, cpv: null, showRate: null, attendRate: null, reachedGate: null });
    } else rows.push(agg(p.name, 'persona', groups.get(p.name)!, p.channels));
  }
  if (unmapped.length) rows.push(agg('Unmapped', 'unmapped', unmapped, [...new Set(unmapped.map(c => String(c.channel)))]));
  const present = new Set(s.campaigns.map(c => String(c.channel)));
  const configuredButAbsent = [...new Set(A.personas.flatMap(p => p.channels))].filter(ch => !present.has(ch));
  return { rows, configuredButAbsent };
}

// ---------------------------------------------------------------- shares
export interface ShareRow { name: string; identifiedShare: number | null; outcomeShare: number | null; spendShare: number | null }

/** Share of identified people vs share of the outcome (verified visitors after the event starts, registrations before),
 * over campaign-attributed people only (walk-ins have no campaign and are excluded). */
export function outcomeShares(s: Snapshot, by: 'campaign' | 'persona'): { outcome: 'verified visitors' | 'registrations'; rows: ShareRow[] } {
  const post = s.phase !== 'pre-event';
  const outcome = post ? 'verified visitors' as const : 'registrations' as const;
  if (by === 'campaign') return { outcome, rows: s.campaigns.map(c => ({ name: c.campaign_name, identifiedShare: c.identifiedShare, outcomeShare: post ? c.visitorShare : c.regShare, spendShare: c.spendShare })) };
  const rows = personaRollup(s).rows.filter(r => r.kind !== 'walk-ins');
  const tot = (f: (r: PersonaRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const ti = tot(r => r.identified), to = tot(r => (post ? r.visitors : r.registered ?? 0)), ts = tot(r => r.spend);
  return { outcome, rows: rows.map(r => ({ name: r.persona, identifiedShare: div(r.identified, ti), outcomeShare: div(post ? r.visitors : r.registered ?? 0, to), spendShare: r.spend >= 0 ? div(r.spend, ts) : null })) };
}

/** Two different "cost per verified visitor" figures exist on purpose. One wording for the UI and the copilot. */
export const COST_LABELS = {
  overall: 'all visitors incl. walk-ins',
  benchmark: 'average cost per visitor across paid campaigns',
  explain: 'Overall = all net spend ÷ every visitor, including walk-ins who came without any campaign. '
    + 'Average across paid campaigns = net spend of campaigns that have spend ÷ only the visitors those campaigns brought (walk-ins and zero-spend campaigns excluded); '
    + 'Invest more / Keep / Fix / Stop compare each campaign with this average. The two differ by design.',
};

/** Default Channels order: decision severity (STOP, FIX, KEEP, SCALE), then cost per outcome (highest first; n/a last).
 * Never sorts by a column that may be all zero (e.g. visitors before the event). */
export const DECISION_ORDER = ['STOP', 'FIX', 'KEEP', 'SCALE'] as const;
export function defaultCampaignOrder(s: Snapshot, decisions: Map<string, string>): CampaignMetrics[] {
  const post = s.phase !== 'pre-event';
  const cost = (c: CampaignMetrics) => (post ? c.cpv : c.cpr);
  const sev = (c: CampaignMetrics) => { const i = DECISION_ORDER.indexOf((decisions.get(c.campaign_id) ?? 'KEEP') as (typeof DECISION_ORDER)[number]); return i < 0 ? 2 : i; };
  return [...s.campaigns].sort((a, b) => sev(a) - sev(b) || (cost(b) ?? -Infinity) - (cost(a) ?? -Infinity) || a.campaign_name.localeCompare(b.campaign_name));
}
