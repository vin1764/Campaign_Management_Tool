// Plan bets: how an indicator value reads, and the task a red / amber flag proposes.
import { addDays } from '../engine/data';
import { FLAG_WORD, ruleText, type IndicatorView, type PlanBet } from '../engine/plan';
import type { TaskDraft } from '../engine/workspace';
import type { AppState } from '../state/useApp';
import { fmt } from './format';

export function showValue(i: Pick<IndicatorView, 'value' | 'unit'>) {
  if (i.value == null) return '—';
  return i.unit === 'share' ? fmt(i.value, 'pct1') : i.unit === 'ratio' ? `${(Math.round(i.value * 100) / 100).toFixed(2)}×` : i.unit === 'inr' ? fmt(i.value, 'inr') : fmt(i.value, 'dec1');
}

/** the task a red / amber flag proposes */
export function flagTaskDraft(st: Pick<AppState, 's' | 'plan'>, bet: PlanBet, i: IndicatorView): TaskDraft {
  const owner = bet.owner ?? st.plan.owners[0] ?? 'APM';
  const action = i.rule?.action ?? (i.flag === 'red' ? `Stop or rethink: ${i.ind.label}` : `Change course: ${i.ind.label}`);
  const title = action.length <= 60 ? action : `${action.slice(0, 57).trimEnd()}…`;
  return {
    title, owner, due: addDays(st.s.asOf, 7), status: 'todo', priority: i.flag === 'red' ? 'P0' : 'P1', campaign_id: null,
    description: `${bet.name}: ${i.ind.label} is ${showValue(i)} — ${FLAG_WORD[i.flag]}${i.rule && i.ruleKind ? ` (${ruleText(i.ruleKind, i.rule, i.unit)})` : ''}.`,
    evidence: `${i.ind.label} ${showValue(i)} at ${st.s.asOf} (${i.ind.source === 'live' ? 'live from the data' : `entered by ${i.entered?.by ?? 'owner'}`}).`,
    kpi: i.ind.label, kpi_target: i.rule ? i.rule.value : null, kpi_metric: { metric: `ind:${i.ind.id}`, campaign_id: null }, category: bet.id,
  };
}

