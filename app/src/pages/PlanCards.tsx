// Overview: the 2026 PLAN (Part 1) next to what the data measures. Plan values come from src/config/plan-2026.json
// (labelled "Plan (Part 1)" with the estimate marker); last edition's actuals, the forecast and the pace position are
// computed. Changing the plan changes only these cards (targets, pace, guardrails) — never a recommendation.
import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { pendingFields, tierRows } from '../engine/plan';
import { usePlanView, WEEKS } from '../ui/planView';
import type { AppState } from '../state/useApp';
import { costAxis } from '../ui/chartAxes';
import { fmt } from '../ui/format';
import { Card, Info } from '../ui/layout';
import { addDays } from '../engine/data';
import { addTask } from '../engine/workspace';
import type { Actions } from '../state/useApp';
import { Mark, Num } from '../ui/Num';

export const PLAN_BADGE = 'Plan (Part 1)';

/** "Plan (Part 1)" + est. marker: every plan number is a team input, not data */
export function PlanBadge({ note }: { note?: string }) {
  return <span className="badge plan" data-testid="plan-badge" title={`Team input from the Part 1 plan (src/config/plan-2026.json, editable). ${note ?? ''}`}>{PLAN_BADGE}<Mark kind="assumption" note="plan value, not measured" /></span>;
}

const pending = (why: string) => <span className="hint" data-testid="plan-pending" title={why}>pending</span>;

export function PlanCards({ st, actions }: { st: AppState; actions: Actions }) {
  const { plan, ref, s } = st;
  const { v, g } = usePlanView(st);
  const tiers = useMemo(() => tierRows(plan, ref), [plan, ref]);
  const missing = useMemo(() => pendingFields(plan), [plan]);
  const why = `${plan.pending_note} Missing now: ${missing.slice(0, 6).join('; ')}${missing.length > 6 ? `; and ${missing.length - 6} more` : ''}.`;
  const data = v.weeks.filter(w => WEEKS.includes(w.weeksOut)).map(w => ({ label: w.weeksOut === 0 ? 'Fest' : `${w.weeksOut}w`, base: w.base, stretch: w.stretch, actual: w.actual }));
  const axis = costAxis(data.flatMap(d => [d.base ?? 0, d.stretch ?? 0, d.actual ?? 0]));
  const f = v.forecast;
  const tiersPending = tiers.filter(t => t.source === 'plan' && t.pending).length;
  const replay = st.s.phase === 'post-event';
  const [done, setDone] = useState<string | null>(null);
  const paceTask = () => {
    if (!v.flag) return;
    const title = v.flag.action.length <= 60 ? v.flag.action.replace(/\.$/, '') : `${v.flag.action.slice(0, 57).trimEnd()}…`;
    actions.mutateWs(w => addTask(w, { title, owner: plan.owners[0] ?? 'APM', due: addDays(s.asOf, 7), status: 'todo', priority: 'P1', campaign_id: null,
      description: `Plan rule (${v.status}): ${v.flag!.text}. ${v.flag!.action}`, evidence: `${v.flag!.text} at ${s.asOf}.`, kpi: 'Confirmed people vs the base pace', kpi_target: v.baseNow, kpi_metric: null }, { by: 'user' }));
    setDone(`Task created: “${title}”. See Manage → Tasks.`);
  };
  const legend = (n: number | null) => (n == null ? 'pending' : fmt(n));
  return (
    <section data-testid="plan-cards">
      <div className="section-head"><h3>2026 plan <PlanBadge /><Info text={`Team inputs from the Part 1 plan (src/config/plan-2026.json): targets, tiers, guardrail limits and rules. Measured from the data: the actual row, confirmed people, the forecast and every guardrail value. Changing the plan moves only these cards, never a recommendation.${missing.length ? ` ${why}` : ''}`} /></h3></div>
      {done && <div className="msg ok" data-testid="pace-task-created" onClick={() => setDone(null)}>{done}</div>}
      <div className="grid2e">
      <Card testid="plan-card" title={tiersPending ? `Tiers (${tiersPending} pending) and guardrails` : 'Tiers and guardrails'} ask={{ section: 'overview-plan', entities: [], asOf: s.asOf }}
        info={`"Actual (this data)" is computed from ${ref?.edition || 'the data'}; the four tiers are plan values. vs actual = tier visitors − actual visitors. Guardrails compare the data with the plan's limits: busiest fest day vs the venue cap, spend vs the plan to date, cost per visitor (net spend ÷ all verified visitors) vs the plan's maximum.${tiersPending ? ` Pending = the value is in the Part 1 hand-off, not yet in the plan file. ${why}` : ''}`}>
        <table className="grid" data-testid="plan-tiers">
          <thead><tr><th>Tier</th><th className="r">Visitors</th><th className="r">vs actual</th><th className="r">₹ / visitor</th></tr></thead>
          <tbody>{tiers.map(t => (
            <tr key={t.id} data-testid={`tier-${t.id}`}>
              <td>{t.source === 'computed' ? 'Actual (this data)' : t.name}</td>
              <td className="r">{t.visitors == null ? pending(why) : <Num v={t.visitors} kind={t.source === 'plan' ? 'assumption' : 'data'} note={t.source === 'plan' ? 'plan value' : undefined} />}</td>
              <td className="r">{t.source === 'computed' ? <span className="hint">—</span> : t.vs2025 == null ? pending(why) : <>{t.vs2025 >= 0 ? '+' : ''}<Num v={t.vs2025} /></>}</td>
              <td className="r">{t.costPerVisitor == null ? (t.source === 'computed' ? <span className="hint">n/a</span> : pending(why)) : <Num v={t.costPerVisitor} f="inr" kind={t.source === 'plan' ? 'assumption' : 'data'} />}</td>
            </tr>))}</tbody>
        </table>
        <div className="guardrails" data-testid="guardrails">
          {g.map(x => (
            <div key={x.id} className="guard" data-testid={`guard-${x.id}`} title={`${x.detail}${x.value != null ? ` Value: ${x.id === 'spend' ? `${Math.round(x.value * 100)}%` : fmt(x.value, x.id === 'cost' ? 'inr' : 'int')}.` : ''}`}>
              <span className={`dot ${x.ok === false ? 'high' : x.ok ? 'ok' : 'info'}`} />
              <span className="gk">{x.label}</span>
              <span className="gv">{x.limit == null ? <span className="hint">limit pending</span>
                : x.value == null ? <span className="hint">{x.id === 'spend' ? 'plan spend pending' : 'n/a'}</span>
                : x.id === 'busiest-day' ? <><Num v={x.value} kind={x.estimate ? 'assumption' : 'data'} /><span className="hint"> of {fmt(x.limit)}</span></>
                : x.id === 'spend' ? <><Num v={x.value} f="pct" kind={x.estimate ? 'assumption' : 'data'} /><span className="hint"> (±{Math.round(x.limit * 100)}%)</span></>
                : <span className={x.ok ? '' : 'bad'}>{x.ok ? 'within' : 'over'} {fmt(x.limit, 'inr')}</span>}</span>
            </div>))}
        </div>
      </Card>
      <Card testid="pace-card" title={replay ? 'This data replayed against the 2026 pace' : 'Confirmed people vs the 2026 pace'} ask={{ section: 'overview-plan', entities: [], asOf: s.asOf }}
        info={`Pace lines = the confirmation curve of ${v.edition || 'a finished edition'} (share of finally-confirmed people who had registered by each week out) × the plan's confirmed targets. The solid line is confirmed people in the active data${replay ? ' — a finished edition replayed against the 2026 plan' : ''}. ${v.available ? `At ${s.asOf}: ${fmt(v.actual)} confirmed; base pace ${fmt(v.baseNow)}, stretch pace ${fmt(v.stretchNow)}.` : ''} ${f.phase === 'pre-event' ? `Forecast: ${fmt(f.visitors)} visitors = confirmed so far × each channel's show-up + walk-ins (${f.basis}; estimate).` : ''}`}
        footer={v.flag ? <div className="pace-rule" data-testid="pace-status" title={v.flag.text}><span className={`dot ${v.status === 'behind base' ? 'high' : 'medium'}`} /><span><b>{v.status === 'behind base' ? 'Behind base' : 'Ahead of stretch'}.</b> Plan rule: <span data-testid="pace-action">{v.flag.action}</span></span><span className="spacer" /><button className="btn" data-testid="pace-task" onClick={paceTask}>Create task</button></div>
          : <div className="pace-rule" data-testid="pace-status"><span className="dot ok" /><span>{v.available ? <><b>On pace</b>: between base and stretch.</> : v.reason}</span></div>}>
        {v.available && (
          <div className="chart" style={{ height: 210 }} data-testid="pace-chart"><ResponsiveContainer>
            <LineChart data={data} margin={{ top: 6, right: 12, bottom: 0, left: 4 }}>
              <CartesianGrid stroke="#eef0f3" vertical={false} />
              <XAxis dataKey="label" fontSize={11} />
              <YAxis fontSize={11} width={48} domain={axis.domain} ticks={axis.ticks} tickFormatter={(x: number) => (x >= 1000 ? `${(x / 1000).toFixed(x % 1000 ? 1 : 0)}k` : String(x))} />
              <Tooltip formatter={(x: unknown) => fmt(Number(x))} />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
              <Line dataKey="stretch" name={`Stretch pace (${legend(plan.targets.confirmed.stretch)} confirmed)`} stroke="#8a94a3" strokeDasharray="2 3" dot={false} isAnimationActive={false} />
              <Line dataKey="base" name={`Base pace (${legend(plan.targets.confirmed.base)} confirmed)`} stroke="#8a94a3" strokeDasharray="6 4" dot={false} isAnimationActive={false} />
              <Line dataKey="actual" name="Confirmed (data)" stroke="#1f4e79" strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
            </LineChart></ResponsiveContainer></div>)}
      </Card>
      </div>
    </section>
  );
}
