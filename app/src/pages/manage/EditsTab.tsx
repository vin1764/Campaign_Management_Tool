import { useMemo, useState } from 'react';
import { istDate, type Dataset, type Edit } from '../../engine/data';
import { addCheckinEdit, deleteCheckinEdit, editDiff, endOfDayIST, spendEdit, statusEdit, TARGET_FIELDS, targetEdit } from '../../engine/edits';
import { statusAsOf } from '../../engine/metrics';
import { CHECKIN_RESULTS, REG_STATUSES, VERIFICATION } from '../../engine/schema';
import type { Actions, AppState } from '../../state/useApp';
import { Num } from '../../ui/Num';
import { fmtDateTime } from '../../ui/format';
import { Drawer, Info, RowMenu } from '../../ui/layout';
import { initials } from '../../ui/listFormat';
import { AskButton } from '../../ui/AskButton';

type Msg = { kind: 'err' | 'ok'; text: string } | null;
const Feedback = ({ m, clear }: { m: Msg; clear: () => void }) => (m ? <div className={`msg ${m.kind}`} onClick={clear}>{m.text}</div> : null);

/** run an edit builder; show its error or apply it */
function useApply(actions: Actions) {
  const [msg, setMsg] = useState<Msg>(null);
  const run = (make: () => Edit) => {
    try { const e = make(); actions.applyEdit(e); setMsg({ kind: 'ok', text: `Applied and logged: ${e.summary}` }); return true; }
    catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); return false; }
  };
  return { msg, setMsg, run };
}

const idOf = (v: string) => v.split(' — ')[0].trim();
function matches(ds: Dataset, table: 'registrations' | 'people', q: string, n = 30): string[] {
  const s = q.trim().toLowerCase();
  if (s.length < 2) return [];
  const out: string[] = [];
  for (const r of ds.tables[table]) {
    const id = String(table === 'registrations' ? r.registration_id : r.person_id);
    const label = table === 'registrations' ? `${id} — ${r.person_name ?? ''} (${r.campaign_name ?? 'no campaign'})` : `${id} — ${r.person_name ?? ''} (${r.person_type})`;
    if (label.toLowerCase().includes(s)) out.push(label);
    if (out.length >= n) break;
  }
  return out;
}

type Kind = 'status' | 'checkins' | 'spend' | 'targets';
const KIND_LABEL: Record<Kind, string> = { status: 'Registration status', checkins: 'Check-ins', spend: 'Daily spend', targets: 'Targets' };

export function EditsTab({ st, actions }: { st: AppState; actions: Actions }) {
  const who = { by: 'user' as const, actor: st.me };
  const [kind, setKind] = useState<Kind | null>(null);
  return (
    <>
      <EditLog st={st} actions={actions} onNew={() => setKind('status')} />
      {kind && (
        <Drawer testid="edit-drawer" title="New data edit" onClose={() => setKind(null)}>
          <div className="seg" role="group" aria-label="What to change">
            {(Object.keys(KIND_LABEL) as Kind[]).map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)} data-testid={`edit-kind-${k}`}>{KIND_LABEL[k]}</button>)}
          </div>
          {kind === 'status' && <StatusEditor st={st} actions={actions} who={who} />}
          {kind === 'checkins' && <CheckinEditor st={st} actions={actions} who={who} />}
          {kind === 'spend' && <SpendEditor st={st} actions={actions} who={who} />}
          {kind === 'targets' && <TargetEditor st={st} actions={actions} who={who} />}
        </Drawer>)}
    </>
  );
}

type EP = { st: AppState; actions: Actions; who: { by: 'user'; actor: string } };

function StatusEditor({ st, actions, who }: EP) {
  const { ds, asOf } = st;
  const { msg, setMsg, run } = useApply(actions);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('cancelled');
  const [date, setDate] = useState(asOf);
  const opts = useMemo(() => matches(ds, 'registrations', q), [ds, q]);
  const reg = ds.tables.registrations.find(r => String(r.registration_id) === idOf(q));
  const current = reg ? statusAsOf(ds, asOf).get(String(reg.registration_id))?.status ?? 'interested' : null;
  return (
    <div className="editor" data-testid="edit-status">
      <header><h3>Registration status</h3></header>
      <Feedback m={msg} clear={() => setMsg(null)} />
      <div className="form-grid">
        <label className="wide">Registration (id or name)<input list="reg-opts" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. R0001 or a name" data-testid="status-search" /></label>
        <datalist id="reg-opts">{opts.map(o => <option key={o} value={o} />)}</datalist>
        <label>New status<select value={status} onChange={e => setStatus(e.target.value)} data-testid="status-new">{REG_STATUSES.map(x => <option key={x}>{x}</option>)}</select></label>
        <label>Effective from (end of day)<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      </div>
      {reg && <p className="hint">{reg.person_name} · {reg.campaign_name} · registered {istDate(reg.registered_at)} · status on {asOf}: <b>{current}</b></p>}
      <button className="btn primary" disabled={!reg} data-testid="status-apply"
        onClick={() => run(() => statusEdit(ds, String(reg!.registration_id), status, endOfDayIST(date), who)) && setQ('')}>Apply status change</button>
    </div>
  );
}

function CheckinEditor({ st, actions, who }: EP) {
  const { ds, asOf, s } = st;
  const { msg, setMsg, run } = useApply(actions);
  const [q, setQ] = useState('');
  const [result, setResult] = useState('admitted');
  const [ver, setVer] = useState('verified');
  const [date, setDate] = useState(s.eventDays.includes(asOf) ? asOf : (s.eventDays[0] ?? asOf));
  const [time, setTime] = useState('12:00');
  const opts = useMemo(() => matches(ds, 'people', q), [ds, q]);
  const person = ds.tables.people.find(p => String(p.person_id) === idOf(q));
  const rows = person ? ds.tables.checkins.filter(c => String(c.person_id) === String(person.person_id)) : [];
  return (
    <div className="editor" data-testid="edit-checkins">
      <header><h3>Check-ins</h3><span className="hint">Only admitted + verified records make someone a visitor.</span></header>
      <Feedback m={msg} clear={() => setMsg(null)} />
      <div className="form-grid">
        <label className="wide">Person (id or name)<input list="person-opts" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. E0002 or a name" data-testid="checkin-search" /></label>
        <datalist id="person-opts">{opts.map(o => <option key={o} value={o} />)}</datalist>
      </div>
      {person && <>
        <table className="grid" style={{ marginTop: 8 }}>
          <thead><tr><th>When</th><th>Result</th><th>Verification</th><th>Source</th><th className="actions">Actions</th></tr></thead>
          <tbody>
            {rows.map(c => <tr key={c.event_id}><td>{String(c.occurred_at).slice(0, 16).replace('T', ' ')}</td><td>{c.result}</td><td>{c.verification}</td><td>{c.source}</td>
              <td className="actions"><button className="btn small danger" onClick={() => run(() => deleteCheckinEdit(ds, String(c.event_id), who))} data-testid="checkin-delete">Remove</button></td></tr>)}
            {!rows.length && <tr><td colSpan={5} className="empty">No check-ins for {person.person_name}.</td></tr>}
          </tbody>
        </table>
        <div className="form-grid" style={{ marginTop: 8 }}>
          <label>Result<select value={result} onChange={e => setResult(e.target.value)}>{CHECKIN_RESULTS.map(x => <option key={x}>{x}</option>)}</select></label>
          <label>Verification<select value={ver} onChange={e => setVer(e.target.value)}>{VERIFICATION.map(x => <option key={x}>{x}</option>)}</select></label>
          <label>Date<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
          <label>Time (IST)<input type="time" value={time} onChange={e => setTime(e.target.value)} /></label>
        </div>
        <div className="form-actions"><button className="btn primary" onClick={() => run(() => addCheckinEdit(ds, String(person.person_id), { result, verification: ver, occurredAt: `${date}T${time}:00+05:30` }, who))}>Add check-in</button></div>
      </>}
    </div>
  );
}

function SpendEditor({ st, actions, who }: EP) {
  const { ds, s } = st;
  const { msg, setMsg, run } = useApply(actions);
  const [cid, setCid] = useState(s.campaigns[0]?.campaign_id ?? '');
  const [date, setDate] = useState('');
  const [vals, setVals] = useState<Record<string, string>>({});
  const days = useMemo(() => [...new Set(ds.tables.daily.filter(d => d.campaign_id === cid).map(d => String(d.activity_date)))].sort(), [ds, cid]);
  const day = date && days.includes(date) ? date : (days[days.length - 1] ?? '');
  const rows = ds.tables.daily.filter(d => d.campaign_id === cid && String(d.activity_date) === day);
  return (
    <div className="editor" data-testid="edit-spend">
      <header><h3>Daily spend</h3><span className="hint">Net ledger amount for one campaign-day (negative = vendor credit).</span></header>
      <Feedback m={msg} clear={() => setMsg(null)} />
      <div className="form-grid">
        <label>Campaign<select value={cid} onChange={e => { setCid(e.target.value); setDate(''); }}>{s.campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
        <label>Day<input type="date" value={day} min={days[0]} max={days[days.length - 1]} onChange={e => setDate(e.target.value)} /></label>
      </div>
      {!days.length && <p className="hint">This campaign has no daily marketing records.</p>}
      {days.length > 0 && !rows.length && <p className="hint">No record for {date}. Pick a day between {days[0]} and {days[days.length - 1]}.</p>}
      {rows.map(r => (
        <div className="row" key={r.activity_id} style={{ marginTop: 8 }}>
          <span className="hint">{r.activity_id}{r.platform ? ` · ${r.platform}` : ''}</span>
          <span>now <Num v={r.marketing_spend_inr} f="inr" /></span>
          <input className="num" type="number" style={{ width: 120 }} value={vals[r.activity_id] ?? ''} placeholder="new ₹" onChange={e => setVals({ ...vals, [r.activity_id]: e.target.value })} />
          <button className="btn primary" disabled={vals[r.activity_id] == null || vals[r.activity_id] === ''}
            onClick={() => run(() => spendEdit(ds, String(r.activity_id), vals[r.activity_id], who)) && setVals({ ...vals, [r.activity_id]: '' })}>Save</button>
        </div>))}
    </div>
  );
}

const TARGET_LABEL: Record<string, string> = {
  identified_external_people_goal: 'Identified goal', registration_goal: 'Registration goal', unique_external_visitors_goal: 'Visitor goal', marketing_budget_inr: 'Budget (₹)',
};

function TargetEditor({ st, actions, who }: EP) {
  const { ds, s } = st;
  const { msg, setMsg, run } = useApply(actions);
  const versions = [...ds.tables.targets].sort((a, b) => String(a.effective_at).localeCompare(String(b.effective_at)));
  const [v, setV] = useState(s.targets?.target_version ?? versions[versions.length - 1]?.target_version ?? '');
  const row = versions.find(t => t.target_version === v);
  const [vals, setVals] = useState<Record<string, string>>({});
  return (
    <div className="editor" data-testid="edit-target">
      <header><h3>Targets</h3><span className="hint">Version in force at {st.asOf}: <b>{s.targets?.target_version ?? 'none'}</b></span></header>
      <Feedback m={msg} clear={() => setMsg(null)} />
      {!versions.length ? <p className="hint">This dataset has no target versions.</p> : <>
        <div className="form-grid">
          <label>Version<select value={v} onChange={e => { setV(e.target.value); setVals({}); }}>{versions.map(t => <option key={t.target_version} value={t.target_version}>{t.target_version} (from {istDate(t.effective_at)})</option>)}</select></label>
          {TARGET_FIELDS.map(f => <label key={f}>{TARGET_LABEL[f]}<input className="num" type="number" placeholder={String(row?.[f] ?? '')} value={vals[f] ?? ''} onChange={e => setVals({ ...vals, [f]: e.target.value })} /></label>)}
        </div>
        <div className="form-actions"><button className="btn primary" onClick={() => run(() => targetEdit(ds, v, vals, who)) && setVals({})}>Save target changes</button></div>
      </>}
    </div>
  );
}

function EditLog({ st, actions, onNew }: { st: AppState; actions: Actions; onNew: () => void }) {
  const edits = [...st.ws.edits].reverse();
  const show = (x: unknown) => (x == null ? '—' : typeof x === 'number' ? x.toLocaleString('en-IN') : String(x));
  return (
    <div className="panel card" data-testid="edit-log">
      <header className="card-header"><div className="ch-text"><h3>Data edits<Info text={`Edits are an overlay on the ${st.active.kind === 'original' ? 'original' : 'uploaded'} data: the source is never changed. Every edit is logged with who, when and before → after, and can be undone. Status changes take effect from the date you pick, so earlier "Data up to" dates are unaffected.`} /></h3></div>
        <div className="ch-actions">
          <AskButton about={{ section: 'manage-edits', entities: [], asOf: st.asOf }} />
          <button className="btn link-quiet" disabled={!edits.length} data-testid="reset-edits" onClick={() => { if (confirm(`Undo all ${edits.length} data edits and go back to the source data?`)) actions.resetEdits(); }}>Reset all edits</button>
          <button className="btn primary" onClick={onNew} data-testid="new-edit">New data edit</button>
        </div></header>
      <div className="lrows">
        {edits.map(e => {
          const diff = editDiff(e).map(d => `${d.field}: ${show(d.before)} → ${show(d.after)}`).join(' · ');
          return (
            <div key={e.id} className="lrow" style={{ cursor: 'default' }} data-testid="edit-row">
              <div className="lmain"><div className="lt"><span title={e.summary}>{e.summary ?? `${e.op} ${e.table} ${e.key ?? ''}`}</span></div><div className="ls" title={diff}>{diff || '—'}</div></div>
              <div className="lr">
                <span className="hint" title={fmtDateTime(e.at)}>{fmtDateTime(e.at).split(',')[0]}</span>
                <span className="avatar" title={`${e.actor ?? e.by}${e.by === 'ai' ? ' (via the Copilot, confirmed)' : ''}`}>{initials(String(e.actor ?? e.by))}</span>
                <RowMenu testid="edit-menu" items={[{ label: 'Undo', onClick: () => actions.undoEdit(e.id), testid: 'undo' }]} />
              </div>
            </div>);
        })}
        {!edits.length && <p className="empty">No edits yet — every screen shows the source data.</p>}
      </div>
    </div>
  );
}
