// Diagnose — growth lead + campaign owners: "where are we losing people, and what do we do about it this week?"
import { useMemo, useState } from 'react';
import { BOTTLENECK_NOTE, bottleneckStrip, taskDraftFromFlag, taskDraftFromLeak } from '../engine/diagnosis';
import { diagnose, leaks as computeLeaks, signalLifts, type Leak } from '../engine/insights';
import { addTask, type TaskDraft } from '../engine/workspace';
import type { Actions, AppState } from '../state/useApp';
import { peopleNames } from '../ui/nav';
import { Mark, Num } from '../ui/Num';
import { Details, Verdict } from '../ui/Layout';
import { diagnoseVerdict, flagsTitle, funnelTitle, leaksTitle, signalsSummary } from '../ui/verdicts';
import { TaskForm } from './manage/TaskForm';
import { draftError } from '../state/taskFilters';

const PAGE = 20;
const FLAGS_SHOWN = 5;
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
  const [allFlags, setAllFlags] = useState(false);
  // flags grouped by campaign (or area), groups ordered by their highest severity; at most FLAGS_SHOWN rows unless "show all"
  const flagGroups = useMemo(() => {
    const rank = { high: 0, medium: 1, info: 2 } as const;
    const m = new Map<string, typeof d.flags>();
    for (const f of d.flags) { if (!m.has(f.campaign_name)) m.set(f.campaign_name, []); m.get(f.campaign_name)!.push(f); }
    const groups = [...m.entries()].map(([g, fs]) => [g, [...fs].sort((a, b) => rank[a.severity] - rank[b.severity])] as const)
      .sort((a, b) => rank[a[1][0].severity] - rank[b[1][0].severity] || b[1].length - a[1].length);
    if (allFlags) return groups;
    let left = FLAGS_SHOWN; const out: (readonly [string, typeof d.flags])[] = [];
    for (const [g, fs] of groups) { if (left <= 0) break; out.push([g, fs.slice(0, left)]); left -= Math.min(left, fs.length); }
    return out;
  }, [d.flags, allFlags]);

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
      <div className="page-head"><h2>Diagnose</h2><p>Where people are lost between stages. Every “why” is computed from this data or labelled a hypothesis.</p></div>
      <Verdict text={diagnoseVerdict(strip)} asOf={asOf} phase={s.phase} />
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
        <header><h3>{funnelTitle(strip)}</h3><span className="hint">Steps ranked by visitors recoverable if the step matched its best campaign — not by raw rate. Campaign-identified people only.</span></header>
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
        <header><h3>{flagsTitle(d.flags)}</h3><span className="hint">Grouped by campaign, highest severity first. Thresholds are assumptions<Mark kind="assumption" /> (Settings).</span></header>
        <table className="grid">
          <tbody>
            {flagGroups.flatMap(([g, fs]) => [
              <tr key={`g-${g}`} className="group"><td colSpan={3}><b>{g}</b></td></tr>,
              ...fs.map((f, i) => (
                <tr key={`${g}-${i}`} data-testid="flag-row">
                  <td style={{ width: 80 }}><span className={`sev ${f.severity}`}>{f.severity}</span></td>
                  <td><b>{f.message}</b><span className="sub">{f.kind} · {f.evidence}</span></td>
                  <td className="r"><button className="btn small" onClick={() => open(taskDraftFromFlag(f, s, st.me))} data-testid="flag-task">Create task</button></td>
                </tr>))])}
            {!d.flags.length && <tr><td colSpan={3} className="empty">No flags at this date.</td></tr>}
          </tbody>
        </table>
        {d.flags.length > FLAGS_SHOWN && <button className="btn small" data-testid="flags-all" onClick={() => setAllFlags(v => !v)}>{allFlags ? 'Show fewer' : `Show all ${d.flags.length}`}</button>}
      </div>

      <div className="panel" data-testid="leaks-panel">
        <header><h3>{leaksTitle(leaks)}</h3><span className="hint">People already reached, lost between stages — largest first. Open a row for the full explanation and the people.</span></header>
        <div data-testid="leaks" className="leaklist">
          {[...leaks].sort((a, b) => b.count - a.count).map(l => <LeakCard key={l.key} l={l} onTask={() => open(taskDraftFromLeak(l, s, st.me))} />)}
        </div>
      </div>

      <div className="panel" data-testid="signals-panel">
        <header><h3>{signalsSummary(lifts)}</h3><span className="hint">Show-up signals: do registrants who did X before the event show up more? Check-ins up to {asOf}.</span></header>
        <Details id="diagnose-signals" summary="Signal table">
        <div data-testid="signals">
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
        </Details>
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
    <div className={`panel leakrow ${showPeople ? 'open' : ''}`} data-testid={`leak-${l.key}`}>
      <div className="leakhead">
        <b className="cnt"><Num v={l.count} /></b>
        <div className="what"><b>{l.label}</b> <span className="badge">{l.stage}</span>
          <span className={`sub ${showPeople ? '' : 'clamp1'}`}>{l.why}</span></div>
        <div className="row">
          <button className="btn small primary" onClick={onTask} data-testid="leak-task">Create task</button>
          {l.count > 0 && <button className="btn small" onClick={() => setShowPeople(v => !v)} data-testid="leak-people">{showPeople ? 'Close' : `Details & ${l.count} people`}</button>}
        </div>
      </div>
      {showPeople && (
        <>
          <p style={{ margin: '6px 0' }}><span className={`badge ${l.evidence === 'hypothesis' ? 'seed' : ''}`}>{EVIDENCE_LABEL[l.evidence]}</span> <b>Suggested action:</b> {l.suggestedAction}</p>
          {l.count > 0 && <div className="hint">By campaign: {groups.map(([g, ps]) => `${g} ${ps.length}`).join(' · ')}</div>}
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
