// The plan's pace view and guardrails for the active state (shared by Overview's verdict and its plan cards).
import { useMemo } from 'react';
import { guardrails, paceView, type Guardrail, type PaceView } from '../engine/plan';
import { weeklyConfirmed } from '../engine/pace';
import type { AppState } from '../state/useApp';

export const WEEKS = [12, 10, 8, 6, 4, 2, 0];

/** one-line plan status for the Overview verdict (null when the plan has nothing to say) */
export function planVerdict(v: PaceView, g: Guardrail[]): string | null {
  const SHORT: Record<Guardrail['id'], string> = { 'busiest-day': 'busiest day over the cap', spend: 'spend off plan', cost: 'cost per visitor over plan' };
  const parts: string[] = [];
  const when = v.forecast.phase === 'pre-event' ? ' by now' : '';
  if (v.flag) parts.push(v.status === 'behind base' ? `behind on confirmed people${when}` : `ahead on confirmed people${when}`);
  for (const x of g) if (x.ok === false) parts.push(SHORT[x.id]);
  return parts.length ? `Plan: ${parts.join(', ')}.` : null;
}

export function usePlanView(st: AppState) {
  const { s, ds, ref, plan } = st;
  const weekly = useMemo(() => weeklyConfirmed(ds, s.asOf, WEEKS), [ds, s.asOf]);
  const v = useMemo(() => paceView(plan, ds, s, ref, weekly), [plan, ds, s, ref, weekly]);
  const g = useMemo(() => guardrails(plan, s, ref, v.forecast), [plan, s, ref, v.forecast]);
  return { v, g };
}

