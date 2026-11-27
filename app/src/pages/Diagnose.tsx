// Diagnose — growth lead + campaign owners: "where do we lose people, and what do we act on?"
// Under the clutter budget: one verdict, "Where we lose people" (4 step rows), "Problems to act on" (leaks + flags
// merged, max 5 visible), and one collapsed line for the signals. Formulas live in the "i" tooltips.
import { withBaseline } from '../engine/taskKpi';
import { useMemo, useState } from 'react';
import { bottleneckStrip, BOTTLENECK_NOTE, type BottleneckStep } from '../engine/diagnosis';
import { diagnose, leaks as computeLeaks, signalLifts, type Leak } from '../engine/insights';
import { funnelSteps, type FunnelStep } from '../engine/overview';
import { addTask, type TaskDraft } from '../engine/workspace';
import type { Actions, AppState } from '../state/useApp';
import { draftError } from '../state/taskFilters';
import { askCopilot } from '../ui/ask';
import { AskButton } from '../ui/AskButton';
import { fmt } from '../ui/format';
import { TIP, VERDICT_LABEL } from '../ui/glossary';
import { ActionList, ActionRow, Card, RowMenu, Verdict } from '../ui/layout';
import { peopleNames } from '../ui/nav';
import { Num } from '../ui/Num';
import { problems, type Problem } from '../ui/problems';
import { diagnoseVerdict, signalsLine } from '../ui/verdicts';
import { TaskForm } from './manage/TaskForm';

const PAGE = 20;
const SHOWN = 5;
const EVIDENCE_LABEL = { measured: 'Measured in this data', hypothesis: 'Hypothesis — not measurable yet', structural: 'Follows from the data structure' } as const;
const STEP_TO: Record<string, string> = { registered: 'Registered', confirmed: 'Confirmed', reachedGate: 'Came', admitted: 'Let in' };
const STEP_NAME: Record<string, string> = { registered: 'Gave details → Registered', confirmed: 'Registered → Confirmed', reachedGate: 'Confirmed → Came', admitted: 'Came → Let in' };

export function Diagnose({ st, actions }: { st: AppState; actions: Actions }) {
  const { s, ds, asOf } = st;
  const d = useMemo(() => diagnose(s), [s]);
  const strip = useMemo(() => bottleneckStrip(s), [s]);
  const steps = useMemo(() => funnelSteps(s), [s]);
  const leaks = useMemo(() => computeLeaks(ds, asOf, s.assumptions), [ds, asOf, s.assumptions]);
  const lifts = useMemo(() => signalLifts(ds, asOf, s.assumptions), [ds, asOf, s.assumptions]);
  const list = useMemo(() => problems(s, strip, leaks, d.flags, st.me), [s, strip, leaks, d.flags, st.me]);
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const open = (t: TaskDraft) => { setErr(null); setDone(null); setDraft(t); };
  const save = () => {
    if (!draft) return;
    const problem = draftError(draft);
    if (problem) { setErr(problem); return; }
    actions.mutateWs(w => addTask(w, withBaseline({ ...draft, title: draft.title.trim() }, st.ds, st.s), { by: 'user' }));
    setDone(draft.title.trim()); setDraft(null);
  };
  const shown = all ? list : list.slice(0, SHOWN);

  return (
    <>
      <div className="page-head"><h2>Diagnose</h2></div>
      <Verdict text={diagnoseVerdict(strip)} />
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

      <div className="grid12">
      <Card className="span6" testid="bottleneck" title="Where we lose people" ask={{ section: 'diagnose-steps', entities: [], asOf }}
        info={`Bar = % of people lost at each step. Could gain = extra visitors if the step converted as well as our best channel (at least ${s.assumptions.bottleneckMinPeople} people). ${BOTTLENECK_NOTE} Hover a row for its best channel.`}>
        <StepLoss steps={steps} strip={strip} />
      </Card>

      <Card className="span6" testid="problems" title="Problems to act on" ask={{ section: 'diagnose-problems', entities: [], asOf }}
        info="Leaks and flags about the same problem are merged. Ranked by severity, then Could gain (this problem's share of its step's estimate), then people affected. Thresholds are editable in Settings."
        footer={list.length > SHOWN && <button className="btn" data-testid="problems-all" onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}>
        <ActionList testid="problem-list">
          {shown.map(p => <ProblemRow key={p.key} p={p} asOf={asOf} onTask={() => open(p.draft)} />)}
          {!list.length && <p className="empty">No problems found at this date.</p>}
        </ActionList>
      </Card>
      </div>

      <details className="more signals-line panel" data-testid="signals-panel">
        <summary data-testid="details-diagnose-signals">{signalsLine(lifts)} · Details <AskButton about={{ section: 'diagnose-signals', entities: [], asOf }} /></summary>
        <div className="more-body" data-testid="signals">
          {!lifts.length ? <p className="hint">Not measurable yet: {s.totals.visitors === 0 ? `no verified admissions exist on or before ${asOf}.` : 'no pre-event engagement records in this data.'}</p> : (
            <table className="grid">
              <thead><tr><th>Signal (before the fest)</th><th className="r">With: people</th><th className="r" title={TIP.turnUp}>With: show-up</th><th className="r">Without: people</th><th className="r" title={TIP.turnUp}>Without: show-up</th><th className="r">Lift</th><th>Verdict</th></tr></thead>
              <tbody>
                {lifts.filter(l => l.verdict !== 'not testable').map(l => (
                  <tr key={l.eventType} title={l.verdict === 'too few people to judge' || l.verdict === 'insufficient data' ? `Weak evidence: fewer than ${s.assumptions.signalMinPeople} people on one side` : undefined}>
                    <td>{l.signal}</td>
                    <td className="r"><Num v={l.withSignal.n} /></td><td className="r"><Num v={l.withSignal.showRate} f="pct" /></td>
                    <td className="r"><Num v={l.without.n} /></td><td className="r"><Num v={l.without.showRate} f="pct" /></td>
                    <td className="r">{l.liftPP == null ? 'n/a' : <><Num v={l.liftPP} f="dec1" /> pp</>}</td>
                    <td>{VERDICT_LABEL[l.verdict] ?? l.verdict}</td>
                  </tr>))}
              </tbody>
            </table>)}
          {lifts.some(l => l.verdict === 'not testable') && <p className="hint" data-testid="untestable-signals"
            title={`Verdict rules: minimum group size ${s.assumptions.signalMinPeople}, noise floor ${s.assumptions.signalNoiseFloorPP} pp (editable). Correlation, not proof of cause.`}>
            Not testable (no comparison group): {lifts.filter(l => l.verdict === 'not testable').map(l => `${l.signal} — ${l.untestable}`).join(' · ')}.</p>}
        </div>
      </details>
    </>
  );
}

/** "Where we lose people": one row per step — plain name, a bar of % lost with its label, Could gain right-aligned. */
function StepLoss({ steps, strip }: { steps: FunnelStep[]; strip: BottleneckStep[] }) {
  const people = steps.filter(x => x.unit === 'people').slice(1);
  const top = strip.find(b => b.top) ?? null;
  // bars are scaled to the largest loss, so the steps compare at a glance (the label gives the exact %)
  const maxPct = Math.max(1e-9, ...strip.map(b => (b.entering > 0 ? (b.entering - b.exiting) / b.entering : 0)));
  return (
    <table className="steploss" data-testid="step-loss">
      <tbody>{people.map(x => {
        const b = strip.find(s => s.to === STEP_TO[x.key]);
        if (!b || x.value == null) return (
          <tr key={x.key} data-testid="step-pending"><td className="sl-name">{STEP_NAME[x.key] ?? x.label}</td>
            <td className="sl-not" colSpan={2}>{x.note ?? 'not yet'}</td></tr>);
        const lost = b.entering - b.exiting;
        const pctLost = b.entering > 0 ? lost / b.entering : 0;
        const hot = b === top;
        const tip = `${b.from} → ${b.to}: ${fmt(lost)} of ${fmt(b.entering)} lost (${fmt(pctLost, 'pct1')}).${b.best ? ` Best channel: ${b.best.campaign_name} (${fmt(b.best.rate, 'pct')} get through).` : ' No channel has enough people to compare.'}`;
        return (
          <tr key={x.key} className={`step ${hot ? 'hot' : ''}`} data-testid={hot ? 'top-step' : 'bottleneck-step'} title={tip}>
            <td className="sl-name">{b.from} → {b.to}</td>
            <td className="sl-bar"><span className="track"><span className="box"><span className="fill" style={{ display: 'block', width: `${Math.max(1, (pctLost / maxPct) * 100)}%` }} /></span><span className="sl-pct"><Num v={pctLost} f="pct1" /> lost</span></span></td>
            <td className="sl-gain">{b.recoverable == null ? <span className="hint">—</span> : <>Could gain +<Num v={Math.round(b.recoverable)} kind="assumption" note={TIP.couldGain} /></>}</td>
          </tr>);
      })}</tbody>
    </table>
  );
}

function ProblemRow({ p, onTask, asOf }: { p: Problem; onTask: () => void; asOf: string }) {
  const [view, setView] = useState<'none' | 'details' | 'people'>('none');
  const toggle = (v: 'details' | 'people') => setView(x => (x === v ? 'none' : v));
  const sevTip = { high: 'High severity', medium: 'Medium severity', info: 'For information' }[p.severity];
  const items = [
    { label: view === 'details' ? 'Hide details' : 'Details', onClick: () => toggle('details'), testid: 'problem-details' },
    ...(p.leak && p.leak.count > 0 ? [{ label: view === 'people' ? 'Hide people' : `Show people (${fmt(p.leak.count)})`, onClick: () => toggle('people'), testid: 'leak-people' }] : []),
    { label: 'Ask Copilot', onClick: () => askCopilot({ about: { section: 'diagnose-problems', entities: [{ kind: 'problem', id: p.key, label: p.title }], asOf } }), testid: 'problem-ask' },
  ];
  return (
    <div className="prow" data-testid={`problem-${p.key}`}>
      <ActionRow testid="problem-row" lead={<span className={`dot ${p.severity}`} title={`${sevTip}${p.couldGain == null ? '' : ` · could gain +${fmt(Math.round(p.couldGain))} visitors (estimate: this problem's share of the ${p.step} step)`}`} aria-label={sevTip} />}
        title={<span title={p.title}>{p.title}</span>} sub={<span title={p.where}>{p.where}</span>}
        actions={<>
          <button className="btn" onClick={onTask} data-testid="problem-task">Create task</button>
          <RowMenu items={items} testid="problem-menu" />
        </>} />
      {view === 'details' && <ProblemDetails p={p} />}
      {view === 'people' && p.leak && <People l={p.leak} />}
    </div>
  );
}

function ProblemDetails({ p }: { p: Problem }) {
  return (
    <div className="prow-detail" data-testid="problem-detail">
      {p.leak && <p>{p.leak.why}</p>}
      {p.leak && <p><b>Suggested action:</b> {p.leak.suggestedAction} <span className="hint">({EVIDENCE_LABEL[p.leak.evidence]})</span></p>}
      {p.flags.length > 0 && <ul className="hint" style={{ margin: '4px 0', paddingLeft: 18 }}>{p.flags.map((f, i) => <li key={i}>{f.message} {f.evidence}</li>)}</ul>}
      {p.leak && p.leak.count > 0 && <p className="hint">By campaign: {Object.entries(p.leak.byCampaign).sort((a, b) => b[1] - a[1]).map(([g, k]) => `${g} ${fmt(k)}`).join(' · ')}</p>}
      {p.couldGain != null && <p className="hint">Could gain <Num v={Math.round(p.couldGain)} kind="assumption" /> visitors: this problem's share of the {p.step} estimate.</p>}
    </div>
  );
}

function People({ l }: { l: Leak }) {
  const [page, setPage] = useState(0);
  const flat = useMemo(() => [...l.people].sort((a, b) => (a.campaign_name ?? '~').localeCompare(b.campaign_name ?? '~')), [l]);
  const pages = Math.max(1, Math.ceil(flat.length / PAGE));
  const slice = flat.slice(page * PAGE, page * PAGE + PAGE);
  return (
    <div className="prow-detail" data-testid="problem-people">
      <table className="grid">
        <thead><tr><th>Campaign</th><th>Person</th><th>Detail</th></tr></thead>
        <tbody>{slice.map(p => <tr key={p.person_id}><td>{p.campaign_name ?? 'Unattributed'}</td><td>{p.person_name}<span className="sub">{p.person_id}</span></td><td>{p.detail}</td></tr>)}</tbody>
      </table>
      <div className="row" style={{ marginTop: 6 }}>
        <button className="btn small" disabled={page === 0} onClick={() => setPage(x => x - 1)}>Previous</button>
        <span className="hint">Page {page + 1} of {pages}</span>
        <button className="btn small" disabled={page >= pages - 1} onClick={() => setPage(x => x + 1)} data-testid="leak-next">Next</button>
      </div>
    </div>
  );
}
