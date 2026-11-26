// Diagnose — growth lead + campaign owners: "where are we losing people, and what do we do about it this week?"
import { useMemo, useState } from 'react';
import { BOTTLENECK_NOTE, bottleneckStrip, taskDraftFromFlag, taskDraftFromLeak } from '../engine/diagnosis';
import { diagnose, leaks as computeLeaks, signalLifts, type Leak } from '../engine/insights';
import { addTask, type TaskDraft } from '../engine/workspace';
import type { Actions, AppState } from '../state/useApp';
import { peopleNames } from '../ui/nav';
import { Mark, Num } from '../ui/Num';
import { TaskForm } from './manage/TaskForm';
import { draftError } from '../state/taskFilters';

const PAGE = 20;
const EVIDENCE_LABEL = { measured: 'measured in this data', hypothesis: 'hypothesis — not measurable yet', structural: 'follows from the data structure' } as const;

export function Diagnose({ st, actions }: { st: AppState; actions: Actions }) {
  const { s, ds, asOf } = st;
  const d = useMemo(() => diagnose(s), [s]);
  const strip = useMemo(() => bottleneckStrip(s), [s]);
  const leaks = useMemo(() => computeLeaks(ds, asOf, s.assumptions), [ds, asOf, s.assumptions]);
  const lifts = useMemo(() => signalLifts(ds, asOf, s.assumptions), [ds, asOf, s.assumptions]);
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const open = (t: TaskDraft) => { setErr(null); setDone(null); setDraft(t); };
  const save = () => {
    if (!draft) return;
    const problem = draftError(draft);
    if (problem) { setErr(problem); return; }
    actions.mutateWs(w => addTask(w, { ...draft, title: draft.title.trim() }, { by: 'user' }));
    setDone(draft.title.trim()); setDraft(null);
  };

  return (
    <>
      <div className="page-head"><h2>Diagnose</h2><p>Where people are lost between stages, as of {asOf}. Every “why” is computed from this data or labelled a hypothesis.</p></div>
      {done && <div className="msg ok" data-testid="task-created">Task created: “{done}”. See Manage → Tasks.</div>}
      {draft && (
        <div className="overlay" role="dialog" aria-modal="true">
          <div className="dialog" style={{ width: 'min(860px, 96vw)' }}>
            <div className="content">
              <TaskForm heading="Create task" draft={draft} onChange={setDraft} campaigns={s.campaigns} names={peopleNames(st)} err={err} saveLabel="Create task" onSave={save} onCancel={() => setDraft(null)} />
            </div>
          </div>
        </div>
      )}

      <div className="panel" data-testid="bottleneck">
        <header><h3>Bottleneck</h3><span className="hint">Ranked by visitors recoverable if the step matched its best campaign — not by raw rate. Campaign-identified people only (walk-ins are a side bucket).</span></header>
        <div className="strip" style={{ gridTemplateColumns: `repeat(${strip.length}, minmax(0, 1fr))` }}>
          {strip.map(x => (
            <div key={x.to} className={`step ${x.top ? 'weakest' : ''}`} data-testid={x.top ? 'top-step' : 'bottleneck-step'}>
              <span className="hint">{x.from} → {x.to}</span>
              <b>{x.rate == null ? 'n/a' : <Num v={x.rate} f="pct" />}</b>
              <span className="hint">{x.best ? <>best: {x.best.campaign_name} <Num v={x.best.rate} f="pct" /> · gap <Num v={x.gap} f="pct1" /></> : `no campaign with ≥ ${s.assumptions.bottleneckMinPeople} people at this step`}</span>
              <span className="recover">{x.recoverable == null ? 'n/a' : <>+<Num v={x.recoverable} kind="assumption" note={`${BOTTLENECK_NOTE}${x.downstreamAssumed ? ' Uses the expected show-up assumption.' : ''}`} /> visitors if this step matched the best campaign</>}</span>
              <span className="hint">{x.note}{x.top ? ' · biggest recoverable' : ''}</span>
            </div>))}
        </div>
        <p className="hint">{BOTTLENECK_NOTE}</p>
      </div>

      <div className="panel" data-testid="flags">
        <header><h3>Flags</h3><span className="hint">Sorted by severity. Thresholds are assumptions<Mark kind="assumption" /> (Settings).</span></header>
        <table className="grid">
          <thead><tr><th>Severity</th><th>What</th><th>Evidence</th><th></th></tr></thead>
          <tbody>
            {d.flags.map((f, i) => (
              <tr key={i}>
                <td><span className={`sev ${f.severity}`}>{f.severity}</span></td>
                <td><b>{f.message}</b><span className="sub">{f.kind}{f.campaign_id ? ` · ${f.campaign_name}` : ''}</span></td>
                <td>{f.evidence}<Mark kind="data" /></td>
                <td className="r"><button className="btn small" onClick={() => open(taskDraftFromFlag(f, s, st.me))} data-testid="flag-task">Create task</button></td>
              </tr>))}
            {!d.flags.length && <tr><td colSpan={4} className="empty">No flags at this date.</td></tr>}
          </tbody>
        </table>
      </div>

      <h3 style={{ margin: '4px 0 10px' }}>Leaks — people already reached, lost between stages</h3>
      <div className="cards2" data-testid="leaks">
        {leaks.map(l => <LeakCard key={l.key} l={l} onTask={() => open(taskDraftFromLeak(l, s, st.me))} />)}
      </div>

      <div className="panel" data-testid="signals">
        <header><h3>Show-up signals</h3><span className="hint">Do registrants who did X before the event show up more? Measured only on check-ins up to {asOf}.</span></header>
        {!lifts.length ? <p className="hint">Not measurable yet: {s.totals.visitors === 0 ? `no verified admissions exist on or before ${asOf}.` : 'no pre-event engagement records in this data.'}</p> : (
          <table className="grid">
            <thead><tr><th>Signal (before the event)</th><th className="r">With: people</th><th className="r">With: show-up</th><th className="r">Without: people</th><th className="r">Without: show-up</th><th className="r">Lift</th><th>Verdict</th></tr></thead>
            <tbody>
              {lifts.filter(l => l.verdict !== 'not testable').map(l => {
                const weak = l.verdict === 'too few people to judge' || l.verdict === 'insufficient data';
                return (
                  <tr key={l.eventType}>
                    <td>{l.signal}<span className="sub">{l.eventType}</span></td>
                    <td className="r"><Num v={l.withSignal.n} /></td><td className="r"><Num v={l.withSignal.showRate} f="pct" /></td>
                    <td className="r"><Num v={l.without.n} /></td><td className="r"><Num v={l.without.showRate} f="pct" /></td>
                    <td className="r">{l.liftPP == null ? 'n/a' : <><Num v={l.liftPP} f="dec1" /> pp</>}</td>
                    <td>{l.verdict}{weak && <span className="badge seed" title={`fewer than ${s.assumptions.signalMinPeople} people on one side (assumption)`}>weak evidence</span>}</td>
                  </tr>);
              })}
            </tbody>
          </table>)}
        {lifts.some(l => l.verdict === 'not testable') && <p className="hint" data-testid="untestable-signals">
          Not testable (no comparison group): {lifts.filter(l => l.verdict === 'not testable').map(l => `${l.signal} — ${l.untestable}`).join(' · ')}.</p>}
        <p className="hint">Verdict rules (minimum group size {s.assumptions.signalMinPeople}, noise floor {s.assumptions.signalNoiseFloorPP} pp) are assumptions<Mark kind="assumption" />. Correlation, not proof of cause.</p>
      </div>
    </>
  );
}

function LeakCard({ l, onTask }: { l: Leak; onTask: () => void }) {
  const [showPeople, setShowPeople] = useState(false);
  const [page, setPage] = useState(0);
  const groups = useMemo(() => {
    const m = new Map<string, Leak['people']>();
    for (const p of l.people) { const k = p.campaign_name ?? 'Unattributed'; if (!m.has(k)) m.set(k, []); m.get(k)!.push(p); }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [l]);
  const flat = groups.flatMap(([g, ps]) => ps.map(p => ({ g, p })));
  const pages = Math.max(1, Math.ceil(flat.length / PAGE));
  const slice = flat.slice(page * PAGE, page * PAGE + PAGE);
  return (
    <div className="panel" data-testid={`leak-${l.key}`}>
      <header><h3>{l.label}</h3><span className="badge">{l.stage}</span><span className="spacer" /><b style={{ fontSize: 20 }}><Num v={l.count} /></b></header>
      <p style={{ margin: '0 0 6px' }}><span className={`badge ${l.evidence === 'hypothesis' ? 'seed' : ''}`}>{EVIDENCE_LABEL[l.evidence]}</span> {l.why}</p>
      <p className="hint" style={{ margin: '0 0 8px' }}><b>Suggested action:</b> {l.suggestedAction}</p>
      {l.count > 0 && <div className="hint">By campaign: {groups.map(([g, ps]) => `${g} ${ps.length}`).join(' · ')}</div>}
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn small primary" onClick={onTask} data-testid="leak-task">Create task</button>
        {l.count > 0 && <button className="btn small" onClick={() => setShowPeople(v => !v)} data-testid="leak-people">{showPeople ? 'Hide people' : `Show ${l.count} people`}</button>}
      </div>
      {showPeople && (
        <>
          <table className="grid" style={{ marginTop: 8 }}>
            <thead><tr><th>Campaign</th><th>Person</th><th>Detail</th></tr></thead>
            <tbody>{slice.map(({ g, p }) => <tr key={p.person_id}><td>{g}</td><td>{p.person_name}<span className="sub">{p.person_id}</span></td><td>{p.detail}</td></tr>)}</tbody>
          </table>
          <div className="row" style={{ marginTop: 6 }}>
            <button className="btn small" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button>
            <span className="hint">Page {page + 1} of {pages}</span>
            <button className="btn small" disabled={page >= pages - 1} onClick={() => setPage(p => p + 1)} data-testid="leak-next">Next</button>
          </div>
        </>)}
    </div>
  );
}
