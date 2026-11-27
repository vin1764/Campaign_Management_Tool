// Overview: the 2026 PLAN (Part 1) next to what the data measures. Plan values come from src/config/plan-2026.json
// (labelled "Plan (Part 1)" with the estimate marker); last edition's actuals, the forecast and the pace position are
// computed. Changing the plan changes only these cards (targets, pace, guardrails) — never a recommendation.
import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { pendingFields, tierRows } from '../engine/plan';
import { visitorFactor, weeklyForecast } from '../engine/pace';
import { usePlanView, WEEKS } from '../ui/planView';
import type { Actions, AppState } from '../state/useApp';
import { costAxis } from '../ui/chartAxes';
import { fmt } from '../ui/format';
import { Card, Info } from '../ui/layout';
import { addDays } from '../engine/data';
import { addTask } from '../engine/workspace';
import { Mark, Num } from '../ui/Num';

export const PLAN_BADGE = 'Plan (Part 1)';

/** "Plan (Part 1)" + est. marker: every plan number is a team input, not data */
export function PlanBadge({ note }: { note?: string }) {
  return <span className="badge plan" data-testid="plan-badge" title={`Team input from the Part 1 plan (src/config/plan-2026.json, editable). ${note ?? ''}`}>{PLAN_BADGE}<Mark kind="assumption" note="plan value, not measured" /></span>;
}

const missingNote = (st: AppState) => {
  const missing = pendingFields(st.plan);
  return missing.length ? `${st.plan.pending_note} Missing now: ${missing.slice(0, 6).join('; ')}${missing.length > 6 ? `; and ${missing.length - 6} more` : ''}.` : '';
};

/** "2026 plan: forecast vs pace" — weekly forecast of verified visitors against the base and stretch pace (half width) */
export function PaceCard({ st, actions, className = '' }: { st: AppState; actions: Actions; className?: string }) {
  const { plan, ref, s, ds } = st;
  const { v } = usePlanView(st);
  const k = visitorFactor(ref);
  const wf = useMemo(() => weeklyForecast(ds, s.asOf, WEEKS, ref, s.assumptions), [ds, s.asOf, ref, s.assumptions]);
  const data = v.weeks.filter(w => WEEKS.includes(w.weeksOut)).map(w => ({
    label: w.weeksOut === 0 ? 'Fest' : `${w.weeksOut}w`,
    base: w.base != null && k != null ? Math.round(w.base * k) : null, stretch: w.stretch != null && k != null ? Math.round(w.stretch * k) : null,
    baseConfirmed: w.base, stretchConfirmed: w.stretch, forecast: wf.find(x => x.weeksOut === w.weeksOut)?.visitors ?? null,
  }));
  const axis = costAxis(data.flatMap(d => [d.base ?? 0, d.stretch ?? 0, d.forecast ?? 0]));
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
    <Card className={className} testid="pace-card" title="2026 plan: forecast vs pace" ask={{ section: 'overview-plan', entities: [], asOf: s.asOf }}
      info={`Forecast (solid) = confirmed people at each week × each channel's show-up + walk-ins, with ${ref?.edition || 'the last finished edition'}'s rates — an estimate. Pace lines = that edition's confirmation curve (share of finally-confirmed people who had registered by each week out) × the plan's confirmed targets (base ${legend(plan.targets.confirmed.base)}, stretch ${legend(plan.targets.confirmed.stretch)} confirmed), shown in visitors with the same show-up and walk-in rates; hover a week for the confirmed numbers. ${s.phase === 'post-event' ? 'This data is a finished edition replayed against the 2026 plan. ' : ''}${v.available ? `At ${s.asOf}: ${fmt(v.actual)} confirmed vs base pace ${fmt(v.baseNow)} and stretch pace ${fmt(v.stretchNow)}.` : ''} ${missingNote(st)}`}
      footer={v.flag ? <div className="pace-rule" data-testid="pace-status" title={v.flag.text}><span className={`dot ${v.status === 'behind base' ? 'high' : 'medium'}`} />
          {s.phase === 'post-event'
            ? <span><b>{v.status === 'behind base' ? 'Ended behind base' : 'Ended ahead of stretch'}</b>: {fmt(v.actual)} confirmed vs {fmt(v.status === 'behind base' ? v.baseNow : v.stretchNow)} on the plan's pace.</span>
            : <><span><b>{v.status === 'behind base' ? 'Behind base' : 'Ahead of stretch'}</b> on confirmed people. Plan rule: <span data-testid="pace-action">{v.flag.action}</span></span><span className="spacer" /><button className="btn" data-testid="pace-task" onClick={paceTask}>Create task</button></>}</div>
        : <div className="pace-rule" data-testid="pace-status"><span className="dot ok" /><span>{v.available ? <><b>On pace</b>: between base and stretch.</> : v.reason}</span></div>}>
      {done && <div className="msg ok" data-testid="pace-task-created" onClick={() => setDone(null)}>{done}</div>}
      {v.available && (
        <div className="chart" style={{ height: 200 }} data-testid="pace-chart"><ResponsiveContainer>
          <LineChart data={data} margin={{ top: 6, right: 12, bottom: 0, left: 4 }}>
            <CartesianGrid stroke="#eef0f3" vertical={false} />
            <XAxis dataKey="label" fontSize={11} />
            <YAxis fontSize={11} width={44} domain={axis.domain} ticks={axis.ticks} tickFormatter={(x: number) => (x >= 1000 ? `${(x / 1000).toFixed(x % 1000 ? 1 : 0)}k` : String(x))} />
            <Tooltip content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as (typeof data)[number];
              return <div className="tip" data-testid="pace-tip"><b>{label === 'Fest' ? 'Fest start' : `${String(label).replace('w', '')} weeks out`}</b>
                <div>Forecast: {d.forecast == null ? '—' : `${fmt(d.forecast)} visitors (est.)`}</div>
                <div>Base pace: {fmt(d.base)} visitors · {fmt(d.baseConfirmed)} confirmed</div>
                <div>Stretch pace: {fmt(d.stretch)} visitors · {fmt(d.stretchConfirmed)} confirmed</div></div>;
            }} />
            <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
            <Line dataKey="stretch" name="Stretch pace" stroke="#8a94a3" strokeDasharray="2 3" dot={false} isAnimationActive={false} />
            <Line dataKey="base" name="Base pace" stroke="#8a94a3" strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            <Line dataKey="forecast" name="Forecast (visitors)" stroke="#1f4e79" strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
          </LineChart></ResponsiveContainer></div>)}
    </Card>
  );
}

/** "2026 plan" section: the tiers (half) and the guardrails (half) */
export function PlanSection({ st }: { st: AppState }) {
  const { plan, ref, s } = st;
  const { g } = usePlanView(st);
  const tiers = useMemo(() => tierRows(plan, ref), [plan, ref]);
  const why = missingNote(st);
  const pendingTiers = tiers.filter(t => t.source === 'plan' && t.pending);
  return (
    <section data-testid="plan-cards">
      <div className="section-head"><h3>2026 plan <PlanBadge /><Info text={`Team inputs from the Part 1 plan (src/config/plan-2026.json): targets, tiers, guardrail limits and rules. Measured from the data: the actual row, the forecast and every guardrail value. Changing the plan moves only these cards and the pace, never a recommendation.${why ? ` ${why}` : ''}`} /></h3></div>
      <div className="grid12">
        <Card className="span6" testid="plan-card" title="Tiers" ask={{ section: 'overview-plan', entities: [], asOf: s.asOf }}
          info={`"Actual (this data)" is computed from ${ref?.edition || 'the data'}; Base, Expected, Stretch and Ceiling are plan values. vs actual = tier visitors − actual visitors. ₹ / visitor, all = net spend ÷ all verified visitors (the Overview tile averages paid campaigns only).`}>
          <table className="grid" data-testid="plan-tiers">
            <thead><tr><th>Tier</th><th className="r">Visitors</th><th className="r">vs actual</th><th className="r">₹ / visitor, all</th></tr></thead>
            <tbody>{tiers.filter(t => !(t.source === 'plan' && t.pending)).map(t => (
              <tr key={t.id} data-testid={`tier-${t.id}`}>
                <td>{t.source === 'computed' ? 'Actual (this data)' : t.name}</td>
                <td className="r">{t.visitors == null ? <span className="hint">n/a</span> : <Num v={t.visitors} kind={t.source === 'plan' ? 'assumption' : 'data'} note={t.source === 'plan' ? 'plan value' : undefined} />}</td>
                <td className="r">{t.source === 'computed' || t.vs2025 == null ? <span className="hint">—</span> : <>{t.vs2025 >= 0 ? '+' : ''}<Num v={t.vs2025} /></>}</td>
                <td className="r">{t.costPerVisitor == null ? <span className="hint">n/a</span> : <Num v={t.costPerVisitor} f="inr" kind={t.source === 'plan' ? 'assumption' : 'data'} />}</td>
              </tr>))}
              {pendingTiers.length > 0 && <tr data-testid="tiers-pending"><td colSpan={4} className="hint" title={`Visitors and spend of these tiers are in the Part 1 hand-off, not yet in the plan file. The confirmed targets that draw the pace lines are already in. ${why}`}>{pendingTiers.map(t => t.name).join(', ')}: pending</td></tr>}
            </tbody>
          </table>
        </Card>
        <Card className="span6" testid="guardrails-card" title="Plan guardrails" info="Each guardrail compares the data with a limit from the plan: the busiest fest day against the venue cap, spend against the plan to date, cost per visitor (net spend ÷ all verified visitors) against the plan's maximum. Before the fest the values are estimates from the forecast.">
          <table className="grid" data-testid="guardrails">
            <thead><tr><th>Guardrail</th><th className="r">Now</th><th className="r">Plan limit</th></tr></thead>
            <tbody>{g.map(x => (
              <tr key={x.id} className="guard" data-testid={`guard-${x.id}`} title={x.detail}>
                <td><span className={`dot ${x.ok === false ? 'high' : x.ok ? 'ok' : 'info'}`} /> {x.label}</td>
                <td className="r">{x.value == null ? <span className="hint">{x.limit == null ? 'limit pending' : x.id === 'spend' ? 'plan spend pending' : 'n/a'}</span>
                  : x.id === 'spend' ? <Num v={x.value} f="pct" kind={x.estimate ? 'assumption' : 'data'} /> : <Num v={x.value} f={x.id === 'cost' ? 'inr' : 'int'} kind={x.estimate ? 'assumption' : 'data'} />}</td>
                <td className="r hint">{x.limit == null ? '' : x.id === 'spend' ? `±${Math.round(x.limit * 100)}%` : `max ${fmt(x.limit, x.id === 'cost' ? 'inr' : 'int')}`}</td>
              </tr>))}</tbody>
          </table>
        </Card>
      </div>
    </section>
  );
}
