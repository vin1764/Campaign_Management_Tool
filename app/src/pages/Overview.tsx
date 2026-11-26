import type { AppState } from '../state/useApp';
import { Mark, Num } from '../ui/Num';
import type { Fmt } from '../ui/format';

function Kpi({ label, v, goal, f = 'int', testid }: { label: string; v: number | null; goal: number | null | undefined; f?: Fmt; testid?: string }) {
  const pct = goal ? Math.min(1, (v ?? 0) / goal) : null;
  return (
    <div className="kpi" data-testid={testid}>
      <div className="k">{label}</div>
      <div className="v"><Num v={v} f={f} /></div>
      <div className="g">{goal != null ? <>Target <Num v={goal} f={f} note="from the target version in force" /> · {pct != null ? `${Math.round(((v ?? 0) / goal) * 100)}%` : ''}</> : 'No target in force'}</div>
      {pct != null && <div className="bar"><i style={{ width: `${pct * 100}%` }} /></div>}
    </div>
  );
}

export function Overview({ st }: { st: AppState }) {
  const { s } = st;
  const T = s.totals, F = T.funnel, tg = s.targets, p = s.projection;
  const max = Math.max(1, F.identified);
  const stages: [string, number, string][] = [
    ['Identified', F.identified, 'external people first seen on or before the date'],
    ['Registered', F.registered, 'distinct external people with a registration'],
    ['Confirmed', F.confirmed, 'status confirmed at the date'],
    ['Reached the gate', F.reachedGate, 'confirmed AND any check-in record'],
    ['Admitted (verified)', F.admitted, 'confirmed AND admitted + verified'],
  ];
  const side: [string, number][] = [['Attended without confirming', T.side.attendedWithoutConfirming], ['Attended without registering', T.side.attendedWithoutRegistering], ['Walk-ins', T.side.walkIns]];
  return (
    <>
      <div className="page-head">
        <h2>Overview</h2>
        <p>Preview — the full Overview (trends, projection detail) comes in the next step. Phase: <b>{s.phase}</b>{tg ? <> · Targets: <b>{tg.target_version}</b></> : null}</p>
      </div>
      <div className="kpis">
        <Kpi label="Identified external people" v={T.identified} goal={tg?.identified_external_people_goal} testid="kpi-identified" />
        <Kpi label="Registrations" v={T.registered} goal={tg?.registration_goal} testid="kpi-registered" />
        <Kpi label="Verified visitors" v={T.visitors} goal={tg?.unique_external_visitors_goal} testid="kpi-visitors" />
        <Kpi label="Net marketing spend" v={T.spend} goal={tg?.marketing_budget_inr} f="inr" testid="kpi-spend" />
      </div>
      <div className="panel">
        <header><h3>Funnel</h3><span className="hint">Strictly nested from “Confirmed” down. Side buckets are verified visitors who did not come through it.</span></header>
        <div className="funnel" data-testid="funnel">
          {stages.map(([l, v, tip]) => <FunnelRow key={l} label={l} v={v} max={max} tip={tip} />)}
          {side.map(([l, v]) => <FunnelRow key={l} label={l} v={v} max={max} side />)}
          <span><b>Verified visitors</b></span><span className="hint">= admitted + the three side buckets</span><span><b><Num v={T.visitors} /></b></span>
        </div>
      </div>
      {p.basis === 'projected' && (
        <div className="panel">
          <header><h3>Projection to the event</h3><span className="hint">Uses assumptions (editable later); no check-ins exist yet.</span></header>
          <div className="row">
            Projected registrations <Num v={p.projectedRegistrations} kind="assumption" /> · projected visitors <Num v={p.projectedVisitors} kind="assumption" />
            {p.goalVisitors != null && <> vs goal <Num v={p.goalVisitors} /></>}
          </div>
          <ul className="hint">{p.assumptionsUsed.map(a => <li key={a}>{a}</li>)}</ul>
        </div>
      )}
      <p className="hint">Visitors = distinct external people with an admitted + verified check-in. <Mark kind="data" /> marks numbers computed from the data; <Mark kind="assumption" /> marks assumptions and plans.</p>
    </>
  );
}

function FunnelRow({ label, v, max, tip, side }: { label: string; v: number; max: number; tip?: string; side?: boolean }) {
  return <>
    <span title={tip} className={side ? 'hint' : ''}>{side ? '↳ ' : ''}{label}</span>
    <div className={`track ${side ? 'side' : ''}`}><i style={{ width: `${(v / max) * 100}%` }} /></div>
    <span><Num v={v} /> <span className="sub" style={{ display: 'inline' }}>{max ? `${((v / max) * 100).toFixed(0)}%` : ''}</span></span>
  </>;
}

export function Placeholder({ title, what }: { title: string; what: string }) {
  return (
    <>
      <div className="page-head"><h2>{title}</h2></div>
      <div className="panel"><p className="hint" style={{ margin: 0 }}>{what}</p></div>
    </>
  );
}
