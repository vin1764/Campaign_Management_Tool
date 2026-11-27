// Overview: the 2026 PLAN (Part 1) next to what the data measures. Plan values come from src/config/plan-2026.json
// (labelled "Plan (Part 1)" with the estimate marker); last edition's actuals, the forecast and the pace position are
// computed. Changing the plan changes only these cards (targets, pace, guardrails) — never a recommendation.
import { useMemo } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { guardrails, paceView, pendingFields, tierRows, type Guardrail, type PaceView } from '../engine/plan';
import { weeklyConfirmed } from '../engine/pace';
import type { AppState } from '../state/useApp';
import { costAxis } from '../ui/chartAxes';
import { fmt } from '../ui/format';
import { Card } from '../ui/layout';
import { Mark, Num } from '../ui/Num';

export const PLAN_BADGE = 'Plan (Part 1)';
const WEEKS = [12, 10, 8, 6, 4, 2, 0];

/** "Plan (Part 1)" + est. marker: every plan number is a team input, not data */
export function PlanBadge({ note }: { note?: string }) {
  return <span className="badge plan" data-testid="plan-badge" title={`Team input from the Part 1 plan (src/config/plan-2026.json, editable). ${note ?? ''}`}>{PLAN_BADGE}<Mark kind="assumption" note="plan value, not measured" /></span>;
}

const pending = (why: string) => <span className="hint" data-testid="plan-pending" title={why}>pending</span>;

/** one-line plan status for the Overview verdict (null when the plan has nothing to say) */
export function planVerdict(v: PaceView, g: Guardrail[]): string | null {
  const SHORT: Record<Guardrail['id'], string> = { 'busiest-day': 'busiest day over the cap', spend: 'spend off plan', cost: '₹/visitor over plan' };
  const parts: string[] = [];
  if (v.flag) parts.push(v.status === 'behind base' ? 'behind base pace' : 'ahead of stretch pace');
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

export function PlanCards({ st }: { st: AppState }) {
  const { plan, ref, s } = st;
  const { v, g } = usePlanView(st);
  const tiers = useMemo(() => tierRows(plan, ref), [plan, ref]);
  const missing = useMemo(() => pendingFields(plan), [plan]);
  const why = `${plan.pending_note} Missing now: ${missing.slice(0, 6).join('; ')}${missing.length > 6 ? `; and ${missing.length - 6} more` : ''}.`;
  const data = v.weeks.filter(w => WEEKS.includes(w.weeksOut)).map(w => ({ label: w.weeksOut === 0 ? 'Fest' : `${w.weeksOut}w`, base: w.base, stretch: w.stretch, actual: w.actual }));
  const axis = costAxis(data.flatMap(d => [d.base ?? 0, d.stretch ?? 0, d.actual ?? 0]));
  const f = v.forecast;
  return (
    <div className="grid2e" data-testid="plan-cards">
      <Card testid="plan-card" title={<>2026 plan <PlanBadge /></>} ask={{ section: 'overview-plan', entities: [], asOf: s.asOf }}
        info={`Last edition's row is computed from ${ref?.edition || 'the data'}; the four tiers are team inputs from the Part 1 plan. vs last edition = tier visitors − last edition's visitors. ${missing.length ? why : ''}`}>
        <table className="grid" data-testid="plan-tiers">
          <thead><tr><th>Tier</th><th className="r">Visitors</th><th className="r">vs last edition</th><th className="r">₹ / visitor</th></tr></thead>
          <tbody>{tiers.map(t => (
            <tr key={t.id} data-testid={`tier-${t.id}`}>
              <td>{t.name}</td>
              <td className="r">{t.visitors == null ? pending(why) : <Num v={t.visitors} kind={t.source === 'plan' ? 'assumption' : 'data'} note={t.source === 'plan' ? 'plan value' : undefined} />}</td>
              <td className="r">{t.source === 'computed' ? <span className="hint">—</span> : t.vs2025 == null ? pending(why) : <>{t.vs2025 >= 0 ? '+' : ''}<Num v={t.vs2025} /></>}</td>
              <td className="r">{t.costPerVisitor == null ? (t.source === 'computed' ? <span className="hint">n/a</span> : pending(why)) : <Num v={t.costPerVisitor} f="inr" kind={t.source === 'plan' ? 'assumption' : 'data'} />}</td>
            </tr>))}</tbody>
        </table>
        <div className="guardrails" data-testid="guardrails">
          {g.map(x => (
            <div key={x.id} className="guard" data-testid={`guard-${x.id}`} title={x.detail}>
              <span className={`dot ${x.ok === false ? 'high' : x.ok ? 'ok' : 'info'}`} />
              <span className="gk">{x.label}</span>
              <span className="gv">{x.value == null ? null : x.id === 'spend' ? <Num v={x.value} f="pct" kind={x.estimate ? 'assumption' : 'data'} /> : <Num v={x.value} f={x.id === 'cost' ? 'inr' : 'int'} kind={x.estimate ? 'assumption' : 'data'} />}
                <span className="hint"> {x.limit == null ? '· limit pending' : x.id === 'spend' ? (x.value == null ? 'plan spend pending' : `· ±${Math.round(x.limit * 100)}%`) : `· max ${fmt(x.limit, x.id === 'cost' ? 'inr' : 'int')}`}</span></span>
            </div>))}
        </div>
      </Card>
      <Card testid="pace-card" title={v.available ? `Confirmed vs the 2026 pace` : 'Pace vs the 2026 plan'} ask={{ section: 'overview-plan', entities: [], asOf: s.asOf }}
        info={`Pace lines = the confirmation curve of ${v.edition || 'a finished edition'} (share of finally-confirmed people who had registered by each week out) × the plan's confirmed targets (base ${fmt(plan.targets.confirmed.base)}, stretch ${fmt(plan.targets.confirmed.stretch)}). The solid line is confirmed people in the active data. Forecast = confirmed × each channel's show-up + walk-ins (${f.basis}).`}>
        <p className="plan-line" data-testid="pace-status">
          <span className={`dot ${v.flag ? (v.status === 'behind base' ? 'high' : 'medium') : 'ok'}`} />{' '}
          {!v.available ? v.reason
            : v.flag ? <><b>{v.status === 'behind base' ? 'Behind base' : 'Ahead of stretch'}</b>: {v.flag.text}. <span data-testid="pace-action">{v.flag.action}</span> <PlanBadge /></>
            : <><b>On pace</b>: {fmt(v.actual)} confirmed, between base ({fmt(v.baseNow)}) and stretch ({fmt(v.stretchNow)}).</>}
        </p>
        {v.available && (
          <div className="chart" style={{ height: 200 }} data-testid="pace-chart"><ResponsiveContainer>
            <LineChart data={data} margin={{ top: 6, right: 12, bottom: 0, left: 4 }}>
              <CartesianGrid stroke="#eef0f3" vertical={false} />
              <XAxis dataKey="label" fontSize={11} />
              <YAxis fontSize={11} width={48} domain={axis.domain} ticks={axis.ticks} tickFormatter={(x: number) => (x >= 1000 ? `${(x / 1000).toFixed(x % 1000 ? 1 : 0)}k` : String(x))} />
              <Tooltip formatter={(x: unknown) => fmt(Number(x))} />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
              <Line dataKey="stretch" name="Stretch pace (plan)" stroke="#8a94a3" strokeDasharray="2 3" dot={false} isAnimationActive={false} />
              <Line dataKey="base" name="Base pace (plan)" stroke="#8a94a3" strokeDasharray="6 4" dot={false} isAnimationActive={false} />
              <Line dataKey="actual" name="Confirmed" stroke="#1f4e79" strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
            </LineChart></ResponsiveContainer></div>)}
        <p className="hint" data-testid="pace-forecast" style={{ margin: '6px 0 0' }}>{f.phase === 'pre-event'
          ? <>Forecast: <Num v={f.visitors} kind="assumption" note={`confirmed ${fmt(f.confirmed)} × show-up per channel + ${fmt(f.walkIns)} walk-ins (${f.walkInsBasis})`} /> visitors ({f.basis}).</>
          : <>The fest has started: <Num v={s.totals.visitors} /> verified visitors so far (actual, not a forecast).</>}</p>
      </Card>
    </div>
  );
}
