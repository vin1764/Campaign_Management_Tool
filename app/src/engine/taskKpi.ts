// Live KPI progress for tasks: a task can name a metric (a campaign KPI or a "people in a leak" count) and stores
// its value at creation (baseline). "Now" is recomputed from the active data — with every data edit — so a task
// shows whether it is moving: baseline → now → target, and "KPI met". Pure functions; no number is written in.
import { BET_KPIS, betKpiValue, type BetKpiKey } from './bets';
import type { Dataset } from './data';
import { leaks } from './insights';
import type { Snapshot } from './metrics';
import { LEAK_NOUN } from './plain';
import type { Task } from './workspace';
import { forecastAt, type ReferenceRates } from './pace';
import { indicatorValue, type BetEntry, type PlanConfig, type PlanIndicator } from './plan';

/** what a bet-indicator KPI ("ind:<id>") needs: the plan, the reference edition and the owners' entries */
export interface PlanCtx { plan: PlanConfig; ref: ReferenceRates | null; entries: BetEntry[] }
const indicatorOf = (pc: PlanCtx | undefined, metric: string): PlanIndicator | null =>
  metric.startsWith('ind:') && pc ? pc.plan.bets.flatMap(b => b.indicators).find(i => i.id === metric.slice(4)) ?? null : null;
const indBetter = (i: PlanIndicator): 'higher' | 'lower' => i.better ?? (i.rules?.scale && (i.rules.scale.op === '<=' || i.rules.scale.op === '<') ? 'lower' : 'higher');

/** metric ids: a bet KPI key ("show_up_rate", "cost_per_visitor", …), "leak:<key>" (people in that leak) or "ind:<id>" (a plan bet indicator) */
export interface KpiRef { metric: string; campaign_id: string | null }
export interface KpiProgress {
  label: string; unit: 'share' | 'inr' | 'count'; better: 'higher' | 'lower';
  baseline: number | null; baselineAt: string | null; now: number | null; target: number | null;
  /** now − baseline, signed so that > 0 is always an improvement */
  gain: number | null;
  met: boolean | null;
}

export const KPI_METRICS = [...BET_KPIS.map(k => k.key as string), 'leak:confirmed_no_show', 'leak:form_abandon', 'leak:waitlist_stuck', 'leak:interested_stale', 'leak:cancelled', 'leak:gate_failure', 'leak:no_intent_confirmed'];

export function kpiMeta(metric: string, pc?: PlanCtx): { label: string; unit: KpiProgress['unit']; better: KpiProgress['better'] } | null {
  const ind = indicatorOf(pc, metric);
  if (ind) return { label: ind.label, unit: ind.unit === 'share' || ind.metric && ['click_rate', 'show_up', 'gate_pass_rate', 'form_completion'].includes(ind.metric) ? 'share' : ind.unit === 'inr' ? 'inr' : 'count', better: indBetter(ind) };
  if (metric.startsWith('leak:')) { const k = metric.slice(5); return { label: `People: ${LEAK_NOUN[k] ?? k}`, unit: 'count', better: 'lower' }; }
  const d = BET_KPIS.find(k => k.key === metric);
  return d ? { label: d.label, unit: d.unit, better: d.better } : null;
}

/** the metric's value in this snapshot (null when the data can't produce it at this date) */
export function kpiValue(ds: Dataset, s: Snapshot, ref: KpiRef, pc?: PlanCtx): number | null {
  const ind = indicatorOf(pc, ref.metric);
  if (ind) return indicatorValue(ind, ds, s, forecastAt(ds, s, pc!.ref), pc!.entries).value;
  if (ref.metric.startsWith('ind:')) return null;
  if (ref.metric.startsWith('leak:')) {
    const l = leaks(ds, s.asOf, s.assumptions).find(x => x.key === ref.metric.slice(5));
    if (!l) return null;
    return ref.campaign_id ? l.people.filter(p => p.campaign_id === ref.campaign_id).length : l.count;
  }
  if (!BET_KPIS.some(k => k.key === ref.metric)) return null;
  return betKpiValue(s, { kpi: ref.metric as BetKpiKey, campaign_ids: ref.campaign_id ? [ref.campaign_id] : [] }).value;
}

/** the baseline to store when a task is created (its metric's value at that as-of date) */
export function withBaseline<T extends { kpi_metric?: KpiRef | null }>(draft: T, ds: Dataset, s: Snapshot, pc?: PlanCtx): T & { kpi_baseline?: number | null; kpi_baseline_at?: string } {
  if (!draft.kpi_metric) return draft;
  return { ...draft, kpi_baseline: kpiValue(ds, s, draft.kpi_metric, pc), kpi_baseline_at: s.asOf };
}

export function kpiProgress(ds: Dataset, s: Snapshot, t: Pick<Task, 'kpi_metric' | 'kpi_baseline' | 'kpi_baseline_at' | 'kpi_target'>, pc?: PlanCtx): KpiProgress | null {
  if (!t.kpi_metric) return null;
  const m = kpiMeta(t.kpi_metric.metric, pc);
  if (!m) return null;
  const now = kpiValue(ds, s, t.kpi_metric, pc);
  const baseline = t.kpi_baseline ?? null, target = t.kpi_target ?? null;
  const sign = m.better === 'higher' ? 1 : -1;
  const gain = now != null && baseline != null ? (now - baseline) * sign : null;
  const met = now == null || target == null ? null : m.better === 'higher' ? now >= target : now <= target;
  return { ...m, baseline, baselineAt: t.kpi_baseline_at ?? null, now, target, gain, met };
}
