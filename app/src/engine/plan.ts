// PLAN layer: the team's 2026 plan from Part 1 (src/config/plan-2026.json, editable in the app). Targets, tiers,
// guardrails, channel spend, persona calls and the five bets with their rules are INPUTS, labelled "Plan (Part 1)".
// This file only COMPARES the plan with what the engine measures; it never changes a recommendation. Changing the plan
// changes targets, pace, guardrails and bet flags — nothing else.
import PLAN_FILE from '../config/plan-2026.json';
import type { Dataset } from './data';
import { clickRate, formFunnel, gatePassRate, per100Identified } from './deck';
import type { Snapshot } from './metrics';
import { forecastAt, paceLine, shareAtDaysOut, type Forecast, type ReferenceRates } from './pace';

export type RuleOp = '>=' | '<=' | '>' | '<';
export interface Rule { op: RuleOp; value: number; text?: string | null; action?: string | null }
export type RuleKind = 'scale' | 'change' | 'stop';
export interface PlanIndicator {
  id: string; label: string; source: 'live' | 'manual';
  metric?: 'paid_vs_peer_ratio' | 'click_rate' | 'show_up' | 'per_100_identified' | 'gate_pass_rate' | 'form_completion';
  params?: { channels?: string[]; peer_channels?: string[]; paid_channels?: string[] };
  unit?: 'share' | 'number' | 'ratio' | 'inr';
  better?: 'higher' | 'lower';
  rules: Record<RuleKind, Rule | null>;
}
export interface PlanBet {
  id: string; name: string; name_pending?: boolean;
  call: 'Double down' | 'Test small' | 'Deprioritise' | null;
  fix_ids: string[]; budget_inr: number | null; owner_weeks: number | null; timing: string | null; owner: string | null;
  expected_extra_visitors: { base: number | null; stretch: number | null };
  main_risk: string | null;
  /** holdout note where the deck specifies one */
  holdout: string | null;
  indicators: PlanIndicator[];
}
export interface PlanTier { id: string; name: string; visitors: number | null; spend_inr: number | null; note?: string }
export interface PlanConfig {
  label: string; edition: string; source: string; complete: boolean; pending_note: string;
  targets: { confirmed: { base: number | null; stretch: number | null }; note?: string };
  tiers: PlanTier[];
  bridge: { note: string; steps: { label: string | null; visitors: number; approx?: boolean }[] };
  guardrails: { busiest_day_cap: number | null; spend_tolerance: number | null; cost_per_visitor_max_inr: number | null };
  pace_rules: { behind_base: string; ahead_of_stretch: string };
  channels: Record<string, { base_spend_inr: number | null; stretch_spend_inr: number | null }>;
  personas: { name: string; call: string | null; base_visitors: number | null }[];
  personas_note?: string;
  funding: { funded_inr: number | null; owner_weeks_funded: number | null; owner_weeks_available: number | null; owner_weeks_reserve: number | null };
  holdout: { share: number | null; people: number | null; detectable_points: number | null };
  owners: string[];
  bets: PlanBet[];
  not_doing: { name: string; reason: string | null }[];
}

/** the plan as shipped in the repository (before any edit made in the app) */
export const PLAN_DEFAULT = PLAN_FILE as unknown as PlanConfig;

/** a value the owner typed for a manual indicator (kept in the workspace with who and when) */
export interface BetEntry { id: string; indicator_id: string; value: number; by: string; at: string; week?: string }

/** Basic shape check for an edited plan (plain messages). */
export function validatePlan(p: unknown): string[] {
  const out: string[] = [];
  const o = p as Partial<PlanConfig>;
  if (!o || typeof o !== 'object') return ['The plan must be a JSON object.'];
  if (!o.targets?.confirmed) out.push('targets.confirmed is missing (base and stretch confirmed people).');
  if (!Array.isArray(o.tiers)) out.push('tiers must be a list.');
  if (!Array.isArray(o.bets)) out.push('bets must be a list.');
  if (!o.guardrails) out.push('guardrails is missing.');
  for (const b of o.bets ?? []) {
    if (!b.id || !b.name) out.push('Every bet needs an id and a name.');
    for (const i of b.indicators ?? []) {
      if (i.source !== 'live' && i.source !== 'manual') out.push(`${b.id}/${i.id}: source must be "live" or "manual".`);
      for (const k of ['scale', 'change', 'stop'] as const) {
        const r = i.rules?.[k];
        if (r && (!['>=', '<=', '>', '<'].includes(r.op) || typeof r.value !== 'number')) out.push(`${b.id}/${i.id}: rule "${k}" needs op (>=, <=, >, <) and a number value.`);
      }
    }
  }
  const nums = (x: unknown, path: string) => { if (x != null && (typeof x !== 'number' || !Number.isFinite(x) || x < 0)) out.push(`${path} must be a number ≥ 0 or null.`); };
  nums(o.targets?.confirmed?.base, 'targets.confirmed.base'); nums(o.targets?.confirmed?.stretch, 'targets.confirmed.stretch');
  nums(o.guardrails?.busiest_day_cap, 'guardrails.busiest_day_cap'); nums(o.guardrails?.cost_per_visitor_max_inr, 'guardrails.cost_per_visitor_max_inr');
  return out;
}

/** which plan values are still missing (shown as "pending" and listed in the report) */
export function pendingFields(p: PlanConfig): string[] {
  const out: string[] = [];
  for (const t of p.tiers) if (t.visitors == null) out.push(`tier ${t.name}: visitors`);
  for (const [ch, v] of Object.entries(p.channels)) if (v.base_spend_inr == null || v.stretch_spend_inr == null) out.push(`channel ${ch}: base/stretch spend`);
  for (const pe of p.personas) if (pe.base_visitors == null) out.push(`persona ${pe.name}: base visitors`);
  for (const b of p.bets) {
    if (b.name_pending) out.push(`${b.id}: name`);
    for (const k of ['call', 'budget_inr', 'owner_weeks', 'timing', 'owner', 'main_risk'] as const) if (b[k] == null) out.push(`${b.id}: ${k}`);
    if (!b.fix_ids.length) out.push(`${b.id}: fix IDs`);
    if (b.expected_extra_visitors.base == null) out.push(`${b.id}: expected extra visitors`);
    for (const i of b.indicators) if (!i.rules.scale && !i.rules.change && !i.rules.stop) out.push(`${b.id}/${i.id}: scale/change/stop rules`);
  }
  for (const n of p.not_doing) if (!n.reason) out.push(`not doing ${n.name}: reason`);
  return out;
}

// ------------------------------------------------------------------ tiers
export interface TierRow { id: string; name: string; visitors: number | null; vs2025: number | null; costPerVisitor: number | null; source: 'computed' | 'plan'; pending: boolean }
export function tierRows(p: PlanConfig, ref: ReferenceRates | null): TierRow[] {
  const base: TierRow = { id: 'actual', name: ref ? `${ref.edition || 'Last edition'} actual` : 'Last edition actual', visitors: ref?.visitors ?? null, vs2025: null, costPerVisitor: ref?.costPerVisitor ?? null, source: 'computed', pending: !ref };
  return [base, ...p.tiers.map(t => ({
    id: t.id, name: t.name, visitors: t.visitors, source: 'plan' as const, pending: t.visitors == null,
    vs2025: t.visitors != null && ref ? t.visitors - ref.visitors : null,
    costPerVisitor: t.visitors && t.spend_inr != null ? t.spend_inr / t.visitors : null,
  }))];
}

// ------------------------------------------------------------------ pace
export interface PaceView {
  available: boolean; reason?: string;
  edition: string | null;
  weeks: { weeksOut: number; share: number | null; base: number | null; stretch: number | null; actual: number | null }[];
  /** at the as-of date */
  daysOut: number; actual: number; baseNow: number | null; stretchNow: number | null;
  status: 'behind base' | 'between base and stretch' | 'ahead of stretch' | 'unknown';
  flag: { kind: 'behind-base' | 'ahead-of-stretch'; text: string; action: string } | null;
  forecast: Forecast;
}

export function paceView(p: PlanConfig, ds: Dataset, s: Snapshot, ref: ReferenceRates | null, weekly: { weeksOut: number; confirmed: number | null }[]): PaceView {
  const forecast = forecastAt(ds, s, ref);
  const curve = ref?.curve ?? null;
  const daysOut = forecast.daysOut;
  const actual = s.totals.funnel.confirmed;
  if (!curve) return { available: false, reason: 'No finished edition in the data to shape the pace (the confirmation curve needs one).', edition: null, weeks: [], daysOut, actual, baseNow: null, stretchNow: null, status: 'unknown', flag: null, forecast };
  const { base, stretch } = p.targets.confirmed;
  const wk = curve.points.map(x => x.weeksOut);
  const bl = base != null ? paceLine(curve, base, wk) : null, sl = stretch != null ? paceLine(curve, stretch, wk) : null;
  const weeks = wk.map((w, i) => ({ weeksOut: w, share: curve.points[i].share, base: bl?.[i].confirmed ?? null, stretch: sl?.[i].confirmed ?? null, actual: weekly.find(x => x.weeksOut === w)?.confirmed ?? null }));
  const sh = shareAtDaysOut(curve, daysOut);
  const baseNow = base != null ? Math.round(base * sh) : null, stretchNow = stretch != null ? Math.round(stretch * sh) : null;
  const status: PaceView['status'] = baseNow == null ? 'unknown' : actual < baseNow ? 'behind base' : stretchNow != null && actual > stretchNow ? 'ahead of stretch' : 'between base and stretch';
  const cap = p.guardrails.busiest_day_cap;
  const flag: PaceView['flag'] = status === 'behind base' ? { kind: 'behind-base', text: `${actual.toLocaleString('en-IN')} confirmed vs ${baseNow!.toLocaleString('en-IN')} on the base pace`, action: p.pace_rules.behind_base }
    : status === 'ahead of stretch' ? { kind: 'ahead-of-stretch', text: `${actual.toLocaleString('en-IN')} confirmed vs ${stretchNow!.toLocaleString('en-IN')} on the stretch pace`, action: p.pace_rules.ahead_of_stretch.replace('{cap}', cap != null ? cap.toLocaleString('en-IN') : 'venue') }
    : null;
  return { available: true, edition: curve.edition, weeks, daysOut, actual, baseNow, stretchNow, status, flag, forecast };
}

// ------------------------------------------------------------------ guardrails
export interface Guardrail { id: 'busiest-day' | 'spend' | 'cost'; label: string; value: number | null; limit: number | null; ok: boolean | null; estimate: boolean; detail: string }
export function guardrails(p: PlanConfig, s: Snapshot, ref: ReferenceRates | null, f: Forecast): Guardrail[] {
  const post = s.phase !== 'pre-event';
  const g = p.guardrails;
  // busiest day: actual peak once the fest has started; before, forecast × the busiest-day share of the reference edition
  const peak = Math.max(0, ...s.totals.visitorsByDay.map(d => d.visitors));
  const busiest = post ? peak : ref?.busiestDayShare != null ? Math.round(f.visitors * ref.busiestDayShare) : null;
  const planSpend = Object.values(p.channels).reduce<number | null>((a, c) => (a == null || c.base_spend_inr == null ? null : a + c.base_spend_inr), 0);
  const planTotal = planSpend ?? p.tiers.find(t => t.id === 'base')?.spend_inr ?? null;
  const shareNow = post ? 1 : ref?.spendShareAtDaysOut(f.daysOut) ?? null;
  const planToDate = planTotal != null && shareNow != null ? planTotal * shareNow : null;
  const spendGap = planToDate ? s.totals.spend / planToDate - 1 : null;
  const cpv = post ? s.totals.cpv : f.visitors > 0 && s.totals.spend > 0 ? s.totals.spend / f.visitors : null;
  return [
    { id: 'busiest-day', label: 'Busiest day vs venue cap', value: busiest, limit: g.busiest_day_cap, ok: busiest == null || g.busiest_day_cap == null ? null : busiest <= g.busiest_day_cap, estimate: !post,
      detail: post ? 'Actual verified visitors on the busiest fest day.' : ref?.busiestDayShare != null ? `Forecast visitors × ${Math.round(ref.busiestDayShare * 100)}% (busiest-day share in ${ref.edition}).` : 'Needs a finished edition to estimate the busiest-day share.' },
    { id: 'spend', label: 'Spend vs plan', value: spendGap, limit: g.spend_tolerance, ok: spendGap == null || g.spend_tolerance == null ? null : Math.abs(spendGap) <= g.spend_tolerance, estimate: !post,
      detail: planTotal == null ? 'Plan spend per channel is pending (Part 1 hand-off).' : `Spent ${Math.round(s.totals.spend).toLocaleString('en-IN')} vs ${Math.round(planToDate ?? 0).toLocaleString('en-IN')} planned to date${post ? '' : ` (plan × ${ref?.edition ?? 'reference'} spend curve)`}.` },
    { id: 'cost', label: 'Cost per visitor (all)', value: cpv, limit: g.cost_per_visitor_max_inr, ok: cpv == null || g.cost_per_visitor_max_inr == null ? null : cpv <= g.cost_per_visitor_max_inr, estimate: !post,
      detail: post ? 'Net spend ÷ verified visitors.' : 'Spend so far ÷ forecast visitors (confirmed × show-up + walk-ins).' },
  ];
}

// ------------------------------------------------------------------ bets
export type FlagColour = 'green' | 'amber' | 'red' | 'none' | 'no-rule' | 'no-value';
export const FLAG_WORD: Record<FlagColour, string> = { green: 'Scale', amber: 'Change', red: 'Stop', none: 'Between the rules', 'no-rule': 'Rule pending', 'no-value': 'No value yet' };
const test = (r: Rule, v: number) => (r.op === '>=' ? v >= r.value : r.op === '<=' ? v <= r.value : r.op === '>' ? v > r.value : v < r.value);

export interface IndicatorView {
  bet: PlanBet; ind: PlanIndicator; value: number | null; unit: 'share' | 'number' | 'ratio' | 'inr';
  /** manual values: who entered it and when */
  entered?: { by: string; at: string } | null;
  breakdown?: { label: string; value: number | null }[];
  flag: FlagColour; rule: Rule | null; ruleKind: RuleKind | null;
  note?: string;
}

export function indicatorValue(ind: PlanIndicator, ds: Dataset, s: Snapshot, f: Forecast, entries: BetEntry[]): Pick<IndicatorView, 'value' | 'unit' | 'entered' | 'breakdown' | 'note'> {
  if (ind.source === 'manual') {
    const last = entries.filter(e => e.indicator_id === ind.id).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    return { value: last?.value ?? null, unit: ind.unit ?? 'number', entered: last ? { by: last.by, at: last.at } : null };
  }
  const ch = ind.params?.channels ?? [];
  switch (ind.metric) {
    case 'paid_vs_peer_ratio': {
      const grp = (chs: string[]) => { const xs = f.byChannel.filter(c => chs.includes(c.channel)); const sp = xs.reduce((a, c) => a + c.spend, 0), ev = xs.reduce((a, c) => a + c.expectedVisitors, 0); return sp > 0 && ev > 0 ? sp / ev : null; };
      const paid = grp(ind.params?.paid_channels ?? []), peer = grp(ind.params?.peer_channels ?? []);
      return { value: paid != null && peer != null ? paid / peer : null, unit: 'ratio', note: 'Paid ₹ per expected visitor ÷ peer ₹ per expected visitor (expected visitor = confirmed × show-up).',
        breakdown: f.byChannel.filter(c => c.spend > 0).map(c => ({ label: c.channel, value: c.costPerExpectedVisitor })) };
    }
    case 'click_rate': return { value: clickRate(s, ch), unit: 'share' };
    case 'show_up': return { value: s.totals.showRate, unit: 'share', note: s.phase === 'pre-event' ? 'Measured once the fest starts.' : undefined };
    case 'per_100_identified': return { value: per100Identified(s, ch), unit: 'number' };
    case 'gate_pass_rate': return { value: gatePassRate(s, ch), unit: 'share', note: s.phase === 'pre-event' ? 'Measured once the fest starts.' : undefined };
    case 'form_completion': return { value: formFunnel(ds, s.asOf).completion, unit: 'share' };
    default: return { value: null, unit: 'number', note: `Unknown metric "${ind.metric}".` };
  }
}

/** Flag from the plan's rules: red (stop) first, then green (scale), then amber (change); otherwise between the rules. */
export function flagFor(ind: PlanIndicator, value: number | null): { flag: FlagColour; rule: Rule | null; ruleKind: RuleKind | null } {
  const r = ind.rules ?? { scale: null, change: null, stop: null };
  if (!r.scale && !r.change && !r.stop) return { flag: 'no-rule', rule: null, ruleKind: null };
  if (value == null) return { flag: 'no-value', rule: null, ruleKind: null };
  if (r.stop && test(r.stop, value)) return { flag: 'red', rule: r.stop, ruleKind: 'stop' };
  if (r.scale && test(r.scale, value)) return { flag: 'green', rule: r.scale, ruleKind: 'scale' };
  if (r.change && test(r.change, value)) return { flag: 'amber', rule: r.change, ruleKind: 'change' };
  return { flag: 'none', rule: null, ruleKind: null };
}

export function betViews(p: PlanConfig, ds: Dataset, s: Snapshot, ref: ReferenceRates | null, entries: BetEntry[]): { bet: PlanBet; indicators: IndicatorView[] }[] {
  const f = forecastAt(ds, s, ref);
  return p.bets.map(bet => ({
    bet,
    indicators: bet.indicators.map(ind => { const v = indicatorValue(ind, ds, s, f, entries); return { bet, ind, ...v, ...flagFor(ind, v.value) }; }),
  }));
}

/** Rule text in plain words, e.g. "Stop if ≥ 3.0×". */
export function ruleText(kind: RuleKind, r: Rule, unit: IndicatorView['unit']): string {
  if (r.text) return r.text;
  const v = unit === 'share' ? `${Math.round(r.value * 1000) / 10}%` : unit === 'ratio' ? `${r.value}×` : unit === 'inr' ? `₹${r.value.toLocaleString('en-IN')}` : String(r.value);
  return `${kind === 'scale' ? 'Scale' : kind === 'change' ? 'Change' : 'Stop'} if ${r.op.replace('>=', '≥').replace('<=', '≤')} ${v}`;
}

/** Task categories: each bet and each fix ID it names. */
export function taskCategories(p: PlanConfig): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  for (const b of p.bets) { out.push({ id: b.id, label: b.name }); for (const f of b.fix_ids) if (!out.some(o => o.id === f)) out.push({ id: f, label: `Fix ${f}` }); }
  return out;
}
