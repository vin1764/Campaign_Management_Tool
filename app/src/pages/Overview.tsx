// Overview — the growth lead: "are we on track, where do we lose people, and what do we do this week?"
// First glance: one computed verdict, four tiles, the biggest leak, where to move money, three actions.
// Everything else is in collapsed Details. Presentation only: every value comes from the engine.
import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { bottleneckStrip } from '../engine/diagnosis';
import { diagnose, leaks as computeLeaks } from '../engine/insights';
import { COST_LABELS, funnelSteps, targetProgress, targetVersions, type TargetProgress } from '../engine/overview';
import { addTask, type TaskDraft } from '../engine/workspace';
import { draftError } from '../state/taskFilters';
import type { Actions, AppState } from '../state/useApp';
import { fmt } from '../ui/format';
import { ActionList, ActionRow, Card, Details, Tile, Verdict, type Tone } from '../ui/layout';
import { peopleNames } from '../ui/nav';
import { Mark, Num } from '../ui/Num';
import { costRatios, funnelTitle, moneyTitle, overviewVerdict, stepName, topStep } from '../ui/verdicts';
import { TaskForm } from './manage/TaskForm';
import { weekActions } from '../ui/actions';

const axisNum = (v: number) => (Math.abs(v) >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : String(v));
const STEP_TO: Record<string, string> = { registered: 'Registered', confirmed: 'Confirmed', reachedGate: 'Reached the gate', admitted: 'Admitted' };

/** status line + tone for a target-progress row (grey when there is no goal) */
function goalStatus(p: TargetProgress | undefined, pre: boolean): { text: React.ReactNode; tone: Tone } {
  if (!p || p.target == null) return { text: 'No goal in force on this date', tone: 'neutral' };
  if (p.projected != null) {
    const ok = p.projected >= p.target;
    return { text: <span data-testid="visitors-projected">Projected <Num v={p.projected} kind="assumption" note="pre-event projection (run-rate × expected show-up + walk-ins)" /> of <Num v={p.target} /> goal — {ok ? 'on track' : 'behind'} (event not started yet)</span>, tone: ok ? 'good' : 'bad' };
  }
  const tone: Tone = p.status === 'met' || p.status === 'on track' ? 'good' : 'bad';
  const gap = p.gap ?? 0;
  const text = p.status === 'met' ? <>Met · goal <Num v={p.target} />{gap < 0 ? <> (+<Num v={-gap} />)</> : null}</>
    : p.status === 'missed' ? <>Missed by <Num v={gap} /> · goal <Num v={p.target} /></>
    : <>{p.status === 'on track' ? 'On track' : 'Behind'} · <Num v={gap} /> to go to <Num v={p.target} />{pre ? '' : ' so far'}</>;
  return { text, tone };
}

export function Overview({ st, actions }: { st: AppState; actions: Actions }) {
  const { s } = st;
  const progress = useMemo(() => targetProgress(s), [s]);
  const versions = useMemo(() => targetVersions(s), [s]);
  const steps = useMemo(() => funnelSteps(s), [s]);
  const strip = useMemo(() => bottleneckStrip(s), [s]);
  const d = useMemo(() => diagnose(s), [s]);
  const T = s.totals, p = s.projection, pre = s.phase === 'pre-event';
  const series = useMemo(() => s.series.map(x => ({ date: x.date.slice(5), regs: x.cumRegs, regGoal: x.regGoal, spend: x.cumSpend, budget: x.budget })), [s]);
  const prog = (k: string) => progress.find(x => x.key === k);
  const top = topStep(strip);
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [bulk, setBulk] = useState<TaskDraft[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // ---- tiles
  const vis = goalStatus(prog('visitors'), pre), reg = goalStatus(prog('registered'), pre);
  const budget = T.budget;
  const used = budget != null && budget > 0 ? T.spend / budget : null;
  const spendTone: Tone = budget == null ? 'neutral' : budget === 0 ? (T.spend > 0 ? 'bad' : 'neutral') : T.spend > budget ? 'bad' : 'good';
  const cost = pre ? T.cpr : T.cpv, bench = pre ? s.blended.cpr : s.blended.cpv;

  // ---- funnel (people stages only)
  const people = steps.filter(x => x.unit === 'people');
  const events = steps.filter(x => x.unit === 'events');
  const maxV = Math.max(1, ...people.map(x => x.value ?? 0));
  const stepInto = (key: string) => strip.find(b => b.to === STEP_TO[key]);

  // ---- money + actions
  const ratio = new Map(costRatios(s).map(r => [r.c.campaign_id, r.ratio]));
  const dec = new Map(d.recommendations.map(r => [r.campaign_id, r.decision]));
  const topSpend = [...s.campaigns].sort((a, b) => b.spend - a.spend).slice(0, 5);
  const lk = useMemo(() => computeLeaks(st.ds, s.asOf, s.assumptions), [st.ds, s.asOf, s.assumptions]);
  // only actionable items: top recoverable step (merged across campaigns), largest other leak, worst-cost campaign
  const actionsList = useMemo(() => weekActions(s, strip, lk, d.flags, d.recommendations, st.me), [s, strip, lk, d, st.me]);
  const names = peopleNames(st);
  const saveOne = () => {
    if (!draft) return;
    const problem = draftError(draft); if (problem) { setErr(problem); return; }
    actions.mutateWs(w => addTask(w, { ...draft, title: draft.title.trim() }, { by: 'user' }));
    setDone(`Task created: “${draft.title.trim()}”. See Manage → Tasks.`); setDraft(null);
  };
  const saveBulk = (sel: TaskDraft[]) => {
    actions.mutateWs(w => sel.reduce((acc, t) => addTask(acc, { ...t, title: t.title.trim() }, { by: 'user' }), w));
    setDone(`${sel.length} task${sel.length === 1 ? '' : 's'} created. See Manage → Tasks.`); setBulk(null);
  };

  return (
    <>
      <div className="page-head"><h2>Overview</h2>{s.targets && <p>Targets in force: <b data-testid="target-version">{s.targets.target_version}</b></p>}</div>
      <Verdict text={overviewVerdict(s, progress, strip)} asOf={s.asOf} phase={s.phase} />
      {done && <div className="msg ok" data-testid="task-created">{done}</div>}

      <div className="tiles">
        <Tile testid="kpi-visitors" label="Verified visitors" value={<Num v={T.visitors} />} status={vis.text} tone={vis.tone} />
        <Tile testid="kpi-registered" label="Registrations" value={<Num v={T.registered} />} status={reg.text} tone={reg.tone} />
        <Tile testid="kpi-spend" label="Net marketing spend" value={<Num v={T.spend} f="inr" />} tone={spendTone}
          status={budget == null ? 'No budget in force' : budget === 0 ? 'Budget in force is zero' : <><Num v={used} f="pct" /> of the <Num v={budget} f="inr" /> budget{T.spend > budget ? ' — over' : ''}</>} />
        <Tile testid="kpi-cost" label={pre ? 'Cost per registration' : 'Cost per verified visitor'} value={<Num v={cost} f="inr" note={COST_LABELS.overall} />} tone="neutral"
          status={<span data-testid="cost-benchmark">Decision benchmark <Num v={bench} f="inr" /> ({pre ? 'campaigns with spend' : 'campaign visitors only'}) <span className="info" title={COST_LABELS.explain}>ⓘ</span></span>} />
      </div>

      <Card testid="funnel" title={funnelTitle(strip)} sub="People only, strictly nested from Confirmed down. Red = the step with the most to recover."
        actions={<a className="btn" href="#/diagnose" data-testid="to-diagnose">Open Diagnose</a>}>
        <div className="bars">
          {people.map(x => {
            const b = stepInto(x.key);
            const isTop = !!b && b === top;
            return (
              <div key={x.key} className={`barrow ${isTop ? 'hot' : ''}`} data-testid={isTop ? 'funnel-top' : undefined}>
                <span className="lbl">{x.label}</span>
                {x.value == null ? <span className="hint">{x.note}</span> : <>
                  <span className="bar"><i style={{ width: `${(x.value / maxV) * 100}%` }} /></span>
                  <span className="val"><Num v={x.value} /></span>
                  <span className="lost">{b ? <>−<Num v={b.entering - b.exiting} /> lost</> : ''}</span>
                </>}
              </div>);
          })}
        </div>
        {top && top.recoverable != null && <p className="lead" data-testid="funnel-recover">
          +<Num v={Math.round(top.recoverable)} kind="assumption" note="upper bound for this step alone; not additive" /> visitors if {stepName(top)} matched the best campaign{top.best ? ` (${top.best.campaign_name})` : ''}.</p>}
        <Details id="overview-events" summary="Event stages (ads → form starts) and drop %">
          <table className="grid">
            <thead><tr><th>Step</th><th className="r">Count</th><th className="r">Drop from previous</th></tr></thead>
            <tbody>{events.map(x => (
              <tr key={x.key}>
                <td>{x.label}{x.unit === 'events' && <span className="unit-tag">events, not people</span>}{x.note && x.value != null && <span className="sub">{x.note}</span>}</td>
                <td className="r">{x.value == null ? <span className="hint">{x.note}</span> : <Num v={x.value} />}</td>
                <td className="r">{x.dropPct == null ? <span className="hint">—</span> : <Num v={x.dropPct} f="pct" />}</td>
              </tr>))}</tbody>
          </table>
        </Details>
      </Card>

      <div className="grid2e">
        <Card testid="money-card" title={moneyTitle(s)} sub={`Top ${topSpend.length} by spend · ${pre ? 'cost per registration' : 'cost per verified visitor'}`}
          footer={<a className="btn" href="#/channels" data-testid="to-channels">Open Channels</a>}>
          <table className="grid money">
            <thead><tr><th>Campaign</th><th className="r">{pre ? 'Cost / reg.' : 'Cost / visitor'}</th><th className="r">vs benchmark</th><th className="r actions">Decision</th></tr></thead>
            <tbody>{topSpend.map(c => {
              const decision = dec.get(c.campaign_id);
              return (
                <tr key={c.campaign_id}>
                  <td>{c.campaign_name}</td>
                  <td className="r"><Num v={pre ? c.cpr : c.cpv} f="inr" /></td>
                  <td className="r">{ratio.has(c.campaign_id) ? `${ratio.get(c.campaign_id)!.toFixed(1)}×` : '—'}</td>
                  <td className="r actions"><span className={`decision ${decision ?? ''}`}>{decision}</span></td>
                </tr>);
            })}</tbody>
          </table>
        </Card>
        <Card testid="actions-card" title={actionsList.length ? `Do this week: ${actionsList.length} action${actionsList.length === 1 ? '' : 's'}, starting with ${actionsList[0].text.split(/ on |:/)[0].toLowerCase()}` : 'Nothing to act on this week'} sub="Computed from the diagnosis: the step to fix first, the largest other leak, the most expensive campaign"
          footer={actionsList.length > 0 && <button className="btn primary" data-testid="actions-bulk" onClick={() => setBulk(actionsList.map(a => a.draft))}>Create tasks ({actionsList.length})</button>}>
          <ActionList testid="week-actions">{actionsList.map((a, i) => (
            <ActionRow key={a.key} testid="week-action" lead={<span className="rank">{i + 1}</span>} title={a.text} sub={a.detail}
              actions={<button className="btn" data-testid="action-task" onClick={() => { setErr(null); setDraft(a.draft); }}>Create task</button>} />))}
          </ActionList>
        </Card>
      </div>

      <div className="panel">
        <header><h3>Details</h3><span className="hint">Targets, projection, visitor breakdown, trends and target history</span></header>
        <Details id="overview-targets" summary="All targets: deadline split, pace and recent pace">
          <table className="grid">
            <thead><tr><th>Goal</th><th className="r">Actual</th><th className="r">Target</th><th>Status</th><th>Detail</th></tr></thead>
            <tbody>{progress.map(x => (
              <tr key={x.key} data-testid={`target-${x.key}`}>
                <td>{x.label}</td><td className="r v"><Num v={x.actual} /></td><td className="r">{x.target == null ? '—' : <Num v={x.target} />}</td>
                <td><span className={`status ${x.status.replace(' ', '-')}`}>{x.projected != null ? `${x.status} (projected)` : x.status}</span></td>
                <td className="hint">
                  {x.afterDeadline > 0 && <div data-testid={`split-${x.key}`}><Num v={x.actual} /> by deadline · +<Num v={x.afterDeadline} /> {x.afterDeadlineWalkIns === x.afterDeadline ? 'walk-ins at the gate' : `after the deadline${x.afterDeadlineWalkIns ? ` (incl. ${x.afterDeadlineWalkIns} walk-ins)` : ''}`}</div>}
                  {x.requiredPerDay != null && x.requiredPerDay > 0 && <div>Needs <Num v={x.requiredPerDay} f="dec1" />/day for {x.daysLeft} day{x.daysLeft === 1 ? '' : 's'} (to {x.deadline})</div>}
                  {x.currentPerDay != null && <div>Recent pace <Num v={x.currentPerDay} f="dec1" />/day</div>}
                </td>
              </tr>))}</tbody>
          </table>
          <p className="hint" data-testid="cost-overall">Cost per verified visitor — {COST_LABELS.overall}: <Num v={T.cpv} f="inr" />. {COST_LABELS.explain}</p>
        </Details>
        <Details id="overview-projection" summary={`Projection (${p.basis === 'actual' ? 'actuals' : 'assumption-based'})`}>
          <div data-testid="projection">
            <span className={`badge ${p.basis === 'actual' ? '' : 'seed'}`}>{p.basis === 'actual' ? 'actual' : 'projected'}</span>
            <table className="grid"><tbody>
              <tr><td>Visitors</td><td className="r"><Num v={p.projectedVisitors} kind={p.basis === 'actual' ? 'data' : 'assumption'} /></td><td className="r hint">goal {p.goalVisitors == null ? 'n/a' : <Num v={p.goalVisitors} />}</td></tr>
              <tr><td>Registrations</td><td className="r"><Num v={p.projectedRegistrations} kind={p.basis === 'actual' ? 'data' : 'assumption'} /></td><td className="r hint">goal {p.goalRegistrations == null ? 'n/a' : <Num v={p.goalRegistrations} />}</td></tr>
              <tr><td>Spend</td><td className="r"><Num v={p.projectedSpend} f="inr" kind={p.basis === 'actual' ? 'data' : 'assumption'} /></td><td className="r hint">budget {T.budget == null ? 'n/a' : <Num v={T.budget} f="inr" />}</td></tr>
            </tbody></table>
            <ul className="hint" style={{ paddingLeft: 18 }}>{p.assumptionsUsed.map(a => <li key={a}>{a} {p.basis === 'projected' && <Mark kind="assumption" />}</li>)}</ul>
          </div>
        </Details>
        <Details id="overview-visitors" summary="Who the verified visitors are (funnel + side buckets)">
          <div data-testid="side-buckets">
            <table className="grid"><tbody>
              <tr><td>Admitted (confirmed → gate → verified)</td><td className="r"><Num v={T.funnel.admitted} /></td></tr>
              <tr><td title="registered, not confirmed at the date, admitted + verified">+ Attended without confirming</td><td className="r"><Num v={T.side.attendedWithoutConfirming} /></td></tr>
              <tr><td title="identified, no registration, not a walk-in">+ Attended without registering</td><td className="r"><Num v={T.side.attendedWithoutRegistering} /></td></tr>
              <tr><td title="no registration, first touch = walk-in">+ Walk-ins</td><td className="r"><Num v={T.side.walkIns} /></td></tr>
              <tr><td><b>= Verified visitors</b></td><td className="r"><b><Num v={T.visitors} /></b></td></tr>
            </tbody></table>
            <p className="hint">Visitor = distinct external person with an admitted + verified check-in on or before the date.</p>
          </div>
        </Details>
        <Details id="overview-trends" summary="Trends: registrations vs goal, spend vs budget">
          <div className="grid2e">
            <div data-testid="trend-regs"><h4>Cumulative registrations vs goal</h4><div className="chart"><ResponsiveContainer>
              <LineChart data={series}><CartesianGrid stroke="#eef0f3" /><XAxis dataKey="date" fontSize={11} minTickGap={24} /><YAxis fontSize={11} tickFormatter={axisNum} />
                <Tooltip /><Legend />
                <Line dataKey="regs" name="Registrations" stroke="#1f4e79" dot={false} isAnimationActive={false} />
                <Line dataKey="regGoal" name="Registration goal" stroke="#8a94a3" strokeDasharray="5 4" dot={false} type="stepAfter" isAnimationActive={false} />
              </LineChart></ResponsiveContainer></div></div>
            <div data-testid="trend-spend"><h4>Cumulative spend vs budget (net of credits)</h4><div className="chart"><ResponsiveContainer>
              <LineChart data={series}><CartesianGrid stroke="#eef0f3" /><XAxis dataKey="date" fontSize={11} minTickGap={24} /><YAxis fontSize={11} tickFormatter={axisNum} />
                <Tooltip formatter={(v: unknown) => fmt(Number(v), 'inr')} /><Legend />
                <Line dataKey="spend" name="Spend" stroke="#1f4e79" dot={false} isAnimationActive={false} />
                <Line dataKey="budget" name="Budget" stroke="#8a94a3" strokeDasharray="5 4" dot={false} type="stepAfter" isAnimationActive={false} />
              </LineChart></ResponsiveContainer></div></div>
          </div>
        </Details>
        <Details id="overview-versions" summary={`Target versions (${versions.length})`}>
          <table className="grid" data-testid="target-versions">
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
        </Details>
      </div>

      {draft && (
        <div className="overlay" role="dialog" aria-modal="true"><div className="dialog" style={{ width: 'min(860px, 96vw)' }}><div className="content">
          <TaskForm heading="Create task" draft={draft} onChange={setDraft} campaigns={s.campaigns} names={names} err={err} saveLabel="Create task" onSave={saveOne} onCancel={() => setDraft(null)} />
        </div></div></div>)}
      {bulk && <BulkTasks drafts={bulk} onCancel={() => setBulk(null)} onSave={saveBulk} />}
    </>
  );
}

function BulkTasks({ drafts, onCancel, onSave }: { drafts: TaskDraft[]; onCancel: () => void; onSave: (sel: TaskDraft[]) => void }) {
  const [pick, setPick] = useState(() => drafts.map(() => true));
  return (
    <div className="overlay" role="dialog" aria-modal="true"><div className="dialog" data-testid="bulk-tasks">
      <header><h3>Create these tasks?</h3></header>
      <div className="content">
        {drafts.map((t, i) => (
          <label key={i} className="row" style={{ alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
            <input type="checkbox" checked={pick[i]} onChange={e => setPick(p => p.map((x, j) => (j === i ? e.target.checked : x)))} />
            <span><b>{t.title}</b><span className="sub">{t.owner} · due {t.due ?? '—'} · KPI: {t.kpi || '—'}</span></span>
          </label>))}
      </div>
      <footer><button className="btn" onClick={onCancel}>Cancel</button><button className="btn primary" data-testid="bulk-save" disabled={!pick.some(Boolean)} onClick={() => onSave(drafts.filter((_, i) => pick[i]))}>Create {pick.filter(Boolean).length}</button></footer>
    </div></div>
  );
}
