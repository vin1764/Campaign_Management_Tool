import { useState } from 'react';
import { addTask, type Task, type TaskDraft, type TaskStatus } from '../../engine/workspace';
import type { Actions, AppState } from '../../state/useApp';
import { peopleNames } from '../../ui/nav';
import { dueWithin7, isOverdue } from '../../state/taskFilters';
import { Num } from '../../ui/Num';

const STATUSES: TaskStatus[] = ['todo', 'doing', 'done'];
type Due = 'all' | 'overdue' | 'week';


const emptyDraft = (me: string): TaskDraft => ({ title: '', description: '', campaign_id: null, owner: me, due: null, status: 'todo', priority: 'P1', kpi: '', kpi_target: null });

export function TasksTab({ st, actions }: { st: AppState; actions: Actions }) {
  const { ws, asOf, s } = st;
  const [owner, setOwner] = useState<string>('all');
  const [due, setDue] = useState<Due>('all');
  const [status, setStatus] = useState<'open' | TaskStatus | 'all'>('open');
  const [editing, setEditing] = useState<{ id: string | null; draft: TaskDraft } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const campaigns = new Map(s.campaigns.map(c => [c.campaign_id, c.campaign_name]));
  const names = peopleNames(st);

  const shown = ws.tasks.filter(t =>
    (owner === 'all' || t.owner === (owner === 'me' ? st.me : owner)) &&
    (due === 'all' || (due === 'overdue' ? isOverdue(t, asOf) : dueWithin7(t, asOf))) &&
    (status === 'all' || (status === 'open' ? t.status !== 'done' : t.status === status)))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));

  const patch = (id: string, p: Partial<Task>, text: string) => actions.mutateWs(w => ({
    ...w, tasks: w.tasks.map(t => (t.id === id ? { ...t, ...p } : t)),
    activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text }],
  }));
  const saveDraft = () => {
    if (!editing) return;
    const d = editing.draft;
    if (!d.title.trim()) { setErr('A task needs a title.'); return; }
    if (d.kpi_target != null && !Number.isFinite(d.kpi_target)) { setErr('KPI target must be a number.'); return; }
    if (editing.id) patch(editing.id, { ...d, title: d.title.trim() }, `Task edited: ${d.title.trim()}`);
    else { try { actions.mutateWs(w => addTask(w, { ...d, title: d.title.trim() }, { by: 'user' })); } catch (e) { setErr((e as Error).message); return; } }
    setEditing(null); setErr(null);
  };
  const remove = (t: Task) => {
    if (!confirm(`Delete task "${t.title}"?`)) return;
    actions.mutateWs(w => ({ ...w, tasks: w.tasks.filter(x => x.id !== t.id), activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: `Task deleted: ${t.title}` }] }));
  };
  const counts = { overdue: ws.tasks.filter(t => isOverdue(t, asOf)).length, week: ws.tasks.filter(t => dueWithin7(t, asOf)).length };

  return (
    <div className="panel">
      <header>
        <h3>Tasks</h3>
        <select value={owner} onChange={e => setOwner(e.target.value)} aria-label="Owner filter">
          <option value="all">All owners</option>
          <option value="me">My tasks ({st.me})</option>
          {names.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <div className="row">
          {(['all', 'overdue', 'week'] as Due[]).map(d => (
            <button key={d} className={`btn small ${due === d ? 'primary' : ''}`} onClick={() => setDue(d)}>
              {d === 'all' ? 'Any deadline' : d === 'overdue' ? `Overdue (${counts.overdue})` : `Due in 7 days (${counts.week})`}
            </button>))}
        </div>
        <select value={status} onChange={e => setStatus(e.target.value as typeof status)} aria-label="Status filter">
          <option value="open">Open (todo + doing)</option><option value="all">All statuses</option>
          {STATUSES.map(x => <option key={x} value={x}>{x}</option>)}
        </select>
        <span className="hint">Deadlines are judged against the as-of date ({asOf}).</span>
        <span className="spacer" />
        <button className="btn primary" onClick={() => { setErr(null); setEditing({ id: null, draft: emptyDraft(st.me) }); }} data-testid="new-task">New task</button>
      </header>

      {editing && (
        <div className="panel" style={{ background: '#fbfcfd' }} data-testid="task-form">
          {err && <div className="msg err">{err}</div>}
          <div className="form-grid">
            <label className="wide">Title<input value={editing.draft.title} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, title: e.target.value } })} autoFocus /></label>
            <label>Owner<input list="people-list" value={editing.draft.owner} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, owner: e.target.value } })} /></label>
            <label>Deadline<input type="date" value={editing.draft.due ?? ''} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, due: e.target.value || null } })} /></label>
            <label>Status<select value={editing.draft.status} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, status: e.target.value as TaskStatus } })}>{STATUSES.map(x => <option key={x}>{x}</option>)}</select></label>
            <label>Priority<select value={editing.draft.priority} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, priority: e.target.value as Task['priority'] } })}>{['P0', 'P1', 'P2'].map(x => <option key={x}>{x}</option>)}</select></label>
            <label>Campaign<select value={editing.draft.campaign_id ?? ''} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, campaign_id: e.target.value || null } })}>
              <option value="">— none —</option>{s.campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
            <label className="wide">KPI (what tells us it worked)<input value={editing.draft.kpi ?? ''} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, kpi: e.target.value } })} /></label>
            <label>KPI target value<input type="number" value={editing.draft.kpi_target ?? ''} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, kpi_target: e.target.value === '' ? null : Number(e.target.value) } })} /></label>
            <label className="wide">Description<input value={editing.draft.description} onChange={e => setEditing({ ...editing, draft: { ...editing.draft, description: e.target.value } })} /></label>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn primary" onClick={saveDraft} data-testid="task-save">{editing.id ? 'Save changes' : 'Create task'}</button>
            <button className="btn" onClick={() => { setEditing(null); setErr(null); }}>Cancel</button>
          </div>
        </div>
      )}
      <datalist id="people-list">{names.map(n => <option key={n} value={n} />)}</datalist>

      <table className="grid" data-testid="tasks-table">
        <thead><tr><th>Task</th><th>Owner</th><th>Deadline</th><th>Status</th><th>Campaign</th><th>KPI</th><th className="r">Target</th><th>Created by</th><th></th></tr></thead>
        <tbody>
          {shown.map(t => (
            <tr key={t.id}>
              <td style={{ maxWidth: 360 }}>
                {t.label === 'Sample' && <span className="badge sample" title="Sample task generated from this dataset's diagnosis when the workspace was created">Sample</span>}{' '}
                <b>{t.title}</b> <span className="badge">{t.priority}</span>
                {t.evidence && <span className="sub" title={t.evidence}>{t.evidence.length > 140 ? t.evidence.slice(0, 140) + '…' : t.evidence}</span>}
              </td>
              <td>{t.owner}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{t.due ?? <span className="hint">—</span>} {isOverdue(t, asOf) && <span className="badge overdue">overdue</span>}</td>
              <td><select className="cell" value={t.status} onChange={e => patch(t.id, { status: e.target.value as TaskStatus }, `Task "${t.title}" → ${e.target.value}`)}>{STATUSES.map(x => <option key={x}>{x}</option>)}</select></td>
              <td>{t.campaign_id ? (campaigns.get(t.campaign_id) ?? <span className="hint" title="Not in the active dataset">{t.campaign_id}</span>) : <span className="hint">—</span>}</td>
              <td>{t.kpi || <span className="hint">—</span>}</td>
              <td className="r">{t.kpi_target != null ? <Num v={t.kpi_target} kind="assumption" note="target set by the team" /> : <span className="hint">—</span>}</td>
              <td><span className={`badge ${t.created_by}`} title={t.created_by === 'ai' ? 'Created by the copilot after a user confirmed it' : t.created_by === 'seed' ? 'Sample generated at workspace creation' : 'Created by a person'}>{t.created_by}</span></td>
              <td className="r" style={{ whiteSpace: 'nowrap' }}>
                <button className="btn small" onClick={() => { setErr(null); setEditing({ id: t.id, draft: { title: t.title, description: t.description, campaign_id: t.campaign_id, owner: t.owner, due: t.due, status: t.status, priority: t.priority, kpi: t.kpi ?? '', kpi_target: t.kpi_target ?? null, evidence: t.evidence } }); }}>Edit</button>{' '}
                <button className="btn small danger" onClick={() => remove(t)}>Delete</button>
              </td>
            </tr>))}
          {!shown.length && <tr><td colSpan={9} className="empty">No tasks match these filters.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
