// Live KPI progress for tasks: a task can name a metric (a campaign KPI or a "people in a leak" count) and stores
// its value at creation (baseline). "Now" is recomputed from the active data — with every data edit — so a task
// shows whether it is moving: baseline → now → target, and "KPI met". Pure functions; no number is written in.
import { BET_KPIS, betKpiValue, type BetKpiKey } from './bets';
import type { Dataset } from './data';
import { leaks } from './insights';
import type { Snapshot } from './metrics';
import { LEAK_NOUN } from './plain';
import type { Task } from './workspace';

/** metric ids: a bet KPI key ("show_up_rate", "cost_per_visitor", …) or "leak:<key>" (people in that leak) */
export interface KpiRef { metric: string; campaign_id: string | null }
export interface KpiProgress {
  label: string; unit: 'share' | 'inr' | 'count'; better: 'higher' | 'lower';
  baseline: number | null; baselineAt: string | null; now: number | null; target: number | null;
  /** now − baseline, signed so that > 0 is always an improvement */
  gain: number | null;
  met: boolean | null;
}

export const KPI_METRICS = [...BET_KPIS.map(k => k.key as string), 'leak:confirmed_no_show', 'leak:form_abandon', 'leak:waitlist_stuck', 'leak:interested_stale', 'leak:cancelled', 'leak:gate_failure', 'leak:no_intent_confirmed'];

export function kpiMeta(metric: string): { label: string; unit: KpiProgress['unit']; better: KpiProgress['better'] } | null {
  if (metric.startsWith('leak:')) { const k = metric.slice(5); return { label: `People: ${LEAK_NOUN[k] ?? k}`, unit: 'count', better: 'lower' }; }
  const d = BET_KPIS.find(k => k.key === metric);
  return d ? { label: d.label, unit: d.unit, better: d.better } : null;
}

/** the metric's value in this snapshot (null when the data can't produce it at this date) */
export function kpiValue(ds: Dataset, s: Snapshot, ref: KpiRef): number | null {
  if (ref.metric.startsWith('leak:')) {
    const l = leaks(ds, s.asOf, s.assumptions).find(x => x.key === ref.metric.slice(5));
    if (!l) return null;
    return ref.campaign_id ? l.people.filter(p => p.campaign_id === ref.campaign_id).length : l.count;
  }
  if (!BET_KPIS.some(k => k.key === ref.metric)) return null;
  return betKpiValue(s, { kpi: ref.metric as BetKpiKey, campaign_ids: ref.campaign_id ? [ref.campaign_id] : [] }).value;
}

/** the baseline to store when a task is created (its metric's value at that as-of date) */
export function withBaseline<T extends { kpi_metric?: KpiRef | null }>(draft: T, ds: Dataset, s: Snapshot): T & { kpi_baseline?: number | null; kpi_baseline_at?: string } {
  if (!draft.kpi_metric) return draft;
  return { ...draft, kpi_baseline: kpiValue(ds, s, draft.kpi_metric), kpi_baseline_at: s.asOf };
}

export function kpiProgress(ds: Dataset, s: Snapshot, t: Pick<Task, 'kpi_metric' | 'kpi_baseline' | 'kpi_baseline_at' | 'kpi_target'>): KpiProgress | null {
  if (!t.kpi_metric) return null;
  const m = kpiMeta(t.kpi_metric.metric);
  if (!m) return null;
  const now = kpiValue(ds, s, t.kpi_metric);
  const baseline = t.kpi_baseline ?? null, target = t.kpi_target ?? null;
  const sign = m.better === 'higher' ? 1 : -1;
  const gain = now != null && baseline != null ? (now - baseline) * sign : null;
  const met = now == null || target == null ? null : m.better === 'higher' ? now >= target : now <= target;
  return { ...m, baseline, baselineAt: t.kpi_baseline_at ?? null, now, target, gain, met };
}
