// Overview — the growth lead's job: "are we on track, and what will we end at?"
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { COST_LABELS, funnelSteps, targetProgress, targetVersions, type TargetProgress } from '../engine/overview';
import type { AppState } from '../state/useApp';
import { fmt } from '../ui/format';
import { Mark, Num } from '../ui/Num';

const PHASE_LABEL = { 'pre-event': 'Pre-event', 'event-days': 'Event days', 'post-event': 'Post-event' } as const;
const axisNum = (v: number) => (Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : String(v));

function ProgressCard({ p }: { p: TargetProgress }) {
  const st = p.status.replace(' ', '-');
  const statusText = p.projected != null ? `${p.status} (projected)` : p.status;
  return (
    <div className="kpi" data-testid={`kpi-${p.key}`}>
      <div className="k">{p.label} <span className={`status ${st}`}>{statusText}</span></div>
      <div className="v"><Num v={p.actual} /></div>
      {p.target != null ? <>
        <div className="g">Target <Num v={p.target} note="target version in force" /> · <Num v={p.share} f="pct" /> of target</div>
        <div className="bar"><i style={{ width: `${Math.min(1, p.share ?? 0) * 100}%` }} /></div>
        {p.afterDeadline > 0 && <div className="line" data-testid={`split-${p.key}`} title="Goals with a deadline count only what happened before it (the event opening).">
          <Num v={p.actual} /> by deadline · +<Num v={p.afterDeadline} /> {p.afterDeadlineWalkIns === p.afterDeadline ? 'walk-ins at the gate' : `after the deadline${p.afterDeadlineWalkIns ? ` (incl. ${p.afterDeadlineWalkIns} walk-ins)` : ''}`}</div>}
        <div className="line">Gap {p.gap! > 0 ? <Num v={p.gap} /> : <b>none — met</b>}</div>
        {p.projected != null ? (
          <div className="line" data-testid="visitors-projected">Projected <Num v={p.projected} kind="assumption" note="pre-event projection (run-rate × expected show-up + walk-ins)" /> vs goal <Num v={p.target} /> (event not started yet)</div>
        ) : <>
          <div className="line">
            {p.requiredPerDay == null ? <>Deadline {p.deadline} passed</>
              : p.requiredPerDay === 0 ? <>Nothing more needed by {p.deadline}</>
              : <>Needs <Num v={p.requiredPerDay} f="dec1" />/day for {p.daysLeft} day{p.daysLeft === 1 ? '' : 's'} (to {p.deadline})</>}
          </div>
          <div className="line">Recent pace {p.currentPerDay == null ? <span title="not observable yet">n/a</span> : <><Num v={p.currentPerDay} f="dec1" />/day</>}</div>
        </>}
      </> : <div className="g">No target version in force on this date</div>}
    </div>
  );
}

export function Overview({ st }: { st: AppState }) {
  const { s } = st;
  const progress = useMemo(() => targetProgress(s), [s]);
  const versions = useMemo(() => targetVersions(s), [s]);
  const steps = useMemo(() => funnelSteps(s), [s]);
  const T = s.totals, p = s.projection;
  const series = useMemo(() => s.series.map(d => ({ date: d.date.slice(5), regs: d.cumRegs, regGoal: d.regGoal, spend: d.cumSpend, budget: d.budget })), [s]);
  const side: [string, number, string][] = [
    ['Attended without confirming', T.side.attendedWithoutConfirming, 'registered, not confirmed at the date, admitted + verified'],
    ['Attended without registering', T.side.attendedWithoutRegistering, 'identified, no registration, not a walk-in'],
    ['Walk-ins', T.side.walkIns, 'no registration, first touch = walk-in'],
  ];
  const spendCard = s.targets ? { used: T.spend, budget: s.targets.marketing_budget_inr } : null;

  return (
    <>
      <div className="page-head">
        <h2>Overview</h2>
        <span className={`phase ${s.phase}`} data-testid="phase">{PHASE_LABEL[s.phase]}</span>
        <p>As of end of {s.asOf} (IST){s.targets ? <> · Targets in force: <b data-testid="target-version">{s.targets.target_version}</b></> : ' · No target version in force'}</p>
      </div>

      <div className="kpis">
        {progress.map(pr => <ProgressCard key={pr.key} p={pr} />)}
        <div className="kpi" data-testid="kpi-spend">
          <div className="k">Net marketing spend</div>
          <div className="v"><Num v={T.spend} f="inr" /></div>
          {spendCard ? <>
            <div className="g">Budget <Num v={spendCard.budget} f="inr" /> · <Num v={spendCard.budget > 0 ? T.spend / spendCard.budget : null} f="pct" /> used</div>
            <div className="bar"><i style={{ width: `${Math.min(1, spendCard.budget > 0 ? T.spend / spendCard.budget : 0) * 100}%` }} /></div>
          </> : <div className="g">No budget in force</div>}
          <div className="line" data-testid="cost-overall">Cost per verified visitor — {COST_LABELS.overall} <Num v={T.cpv} f="inr" /> <span className="info" title={COST_LABELS.explain}>ⓘ</span></div>
          <div className="line" data-testid="cost-benchmark">Benchmark — {COST_LABELS.benchmark} <Num v={s.phase === 'pre-event' ? s.blended.cpr : s.blended.cpv} f="inr" />{s.phase === 'pre-event' ? ' per registration' : ''} <span className="info" title={COST_LABELS.explain}>ⓘ</span></div>
        </div>
      </div>

      <div className="grid2">
        <div className="panel" data-testid="funnel">
          <header><h3>Funnel</h3><span className="hint">Events (anonymous counts) → people (distinct, strictly nested from Confirmed down)</span></header>
          <div className="chart" style={{ height: 300 }}>
            <ResponsiveContainer>
              <BarChart data={steps} layout="vertical" margin={{ left: 10, right: 30 }}>
                <CartesianGrid horizontal={false} stroke="#eef0f3" />
                <XAxis type="number" scale="sqrt" tickFormatter={axisNum} fontSize={11} />
                <YAxis type="category" dataKey="label" width={150} fontSize={12} />
                <Tooltip formatter={(v: unknown) => fmt(Number(v))} />
                <Bar dataKey="value" isAnimationActive={false}>
                  {steps.map(x => <Cell key={x.key} fill={x.unit === 'events' ? '#9fb7cc' : '#1f4e79'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="hint">Bar length uses a square-root scale so small stages stay visible. Light bars are events, not people.</p>
          <table className="grid">
            <thead><tr><th>Step</th><th className="r">Count</th><th className="r">Drop from previous</th></tr></thead>
            <tbody>
              {steps.map(x => (
                <tr key={x.key}>
                  <td>{x.label}{x.unit === 'events' && <span className="unit-tag">events, not people</span>}{x.note && x.value != null && <span className="sub">{x.note}</span>}</td>
                  <td className="r">{x.value == null ? <span className="hint">{x.note}</span> : <Num v={x.value} />}</td>
                  <td className="r">{x.dropPct == null ? <span className="hint">—</span> : <Num v={x.dropPct} f="pct" />}</td>
                </tr>))}
            </tbody>
          </table>
        </div>
        <div>
          <div className="panel" data-testid="side-buckets">
            <header><h3>Verified visitors</h3><span className="hint">Admitted through the funnel + side buckets = total</span></header>
            <table className="grid">
              <tbody>
                <tr><td>Admitted (confirmed → gate → verified)</td><td className="r"><Num v={T.funnel.admitted} /></td></tr>
                {side.map(([l, v, tip]) => <tr key={l}><td title={tip}>+ {l}</td><td className="r"><Num v={v} /></td></tr>)}
                <tr><td><b>= Verified visitors</b></td><td className="r"><b><Num v={T.visitors} /></b></td></tr>
              </tbody>
            </table>
            <p className="hint">Visitor = distinct external person with an admitted + verified check-in on or before the date.</p>
          </div>
          <div className="panel" data-testid="projection">
            <header><h3>Projection</h3><span className={`badge ${p.basis === 'actual' ? '' : 'seed'}`}>{p.basis === 'actual' ? 'actual' : 'projected'}</span></header>
            <table className="grid"><tbody>
              <tr><td>Visitors</td><td className="r"><Num v={p.projectedVisitors} kind={p.basis === 'actual' ? 'data' : 'assumption'} /></td><td className="r hint">goal {p.goalVisitors == null ? 'n/a' : <Num v={p.goalVisitors} />}</td></tr>
              <tr><td>Registrations</td><td className="r"><Num v={p.projectedRegistrations} kind={p.basis === 'actual' ? 'data' : 'assumption'} /></td><td className="r hint">goal {p.goalRegistrations == null ? 'n/a' : <Num v={p.goalRegistrations} />}</td></tr>
              <tr><td>Spend</td><td className="r"><Num v={p.projectedSpend} f="inr" kind={p.basis === 'actual' ? 'data' : 'assumption'} /></td><td className="r hint">budget {s.totals.budget == null ? 'n/a' : <Num v={s.totals.budget} f="inr" />}</td></tr>
            </tbody></table>
            <ul className="hint" style={{ paddingLeft: 18 }}>{p.assumptionsUsed.map(a => <li key={a}>{a} {p.basis === 'projected' && <Mark kind="assumption" />}</li>)}</ul>
          </div>
        </div>
      </div>

      <div className="grid2e">
        <div className="panel" data-testid="trend-regs">
          <header><h3>Cumulative registrations vs goal</h3><span className="hint">Goal line follows the target version in force each day</span></header>
          <div className="chart"><ResponsiveContainer>
            <LineChart data={series}><CartesianGrid stroke="#eef0f3" /><XAxis dataKey="date" fontSize={11} minTickGap={24} /><YAxis fontSize={11} tickFormatter={axisNum} />
              <Tooltip /><Legend />
              <Line dataKey="regs" name="Registrations (data)" stroke="#1f4e79" dot={false} isAnimationActive={false} />
              <Line dataKey="regGoal" name="Registration goal" stroke="#b07a00" strokeDasharray="5 4" dot={false} type="stepAfter" isAnimationActive={false} />
            </LineChart></ResponsiveContainer></div>
        </div>
        <div className="panel" data-testid="trend-spend">
          <header><h3>Cumulative spend vs budget</h3><span className="hint">Net of vendor credits</span></header>
          <div className="chart"><ResponsiveContainer>
            <LineChart data={series}><CartesianGrid stroke="#eef0f3" /><XAxis dataKey="date" fontSize={11} minTickGap={24} /><YAxis fontSize={11} tickFormatter={axisNum} />
              <Tooltip formatter={(v: unknown) => fmt(Number(v), 'inr')} /><Legend />
              <Line dataKey="spend" name="Spend (data)" stroke="#1f4e79" dot={false} isAnimationActive={false} />
              <Line dataKey="budget" name="Budget" stroke="#b07a00" strokeDasharray="5 4" dot={false} type="stepAfter" isAnimationActive={false} />
            </LineChart></ResponsiveContainer></div>
        </div>
      </div>

      <div className="panel" data-testid="target-versions">
        <header><h3>Target versions</h3><span className="hint">Targets changed during the campaign; only versions known on {s.asOf} are shown</span></header>
        <table className="grid">
          <thead><tr><th>Version</th><th>From</th><th className="r">Identified</th><th className="r">Registrations</th><th className="r">Visitors</th><th className="r">Budget</th><th>Changed vs previous</th></tr></thead>
          <tbody>
            {versions.map(v => (
              <tr key={v.version}>
                <td><b>{v.version}</b> {v.inForce && <span className="badge ai">in force</span>}</td><td>{v.effective}</td>
                <td className="r"><Num v={v.values.identified} /></td><td className="r"><Num v={v.values.registrations} /></td>
                <td className="r"><Num v={v.values.visitors} /></td><td className="r"><Num v={v.values.budget} f="inr" /></td>
                <td>{v.changes.length ? v.changes.map(c => <div key={c.field}>{c.field}: {fmt(c.from)} → <b>{fmt(c.to)}</b></div>) : <span className="hint">{versions[0] === v ? 'first version' : 'no change'}</span>}</td>
              </tr>))}
            {!versions.length && <tr><td colSpan={7} className="empty">No target version is in force yet on this date.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
