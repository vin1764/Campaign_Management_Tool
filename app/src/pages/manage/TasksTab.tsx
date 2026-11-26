// Manage → Tasks, a list in the Linear / Asana pattern: one line per task, grouped by status, a status circle that
// cycles todo → doing → done, the campaign as the only muted line, due date + owner avatar + "⋯" on the right.
// Clicking a row opens a drawer that holds every field, the evidence and the history. Presentation only.
import { useMemo, useState } from 'react';
import { addTask, patchTask, type Task, type TaskDraft, type TaskStatus } from '../../engine/workspace';
import type { Actions, AppState } from '../../state/useApp';
import { draftError, dueWithin7, isOverdue } from '../../state/taskFilters';
import { Drawer, Info, RowMenu } from '../../ui/layout';
import { initials, shortDate, when } from '../../ui/listFormat';
import { peopleNames } from '../../ui/nav';
import { TaskForm } from './TaskForm';
import { AskButton } from '../../ui/AskButton';

const STATUSES: TaskStatus[] = ['todo', 'doing', 'done'];
const STATUS_LABEL: Record<TaskStatus, string> = { todo: 'To do', doing: 'Doing', done: 'Done' };
const NEXT: Record<TaskStatus, TaskStatus> = { todo: 'doing', doing: 'done', done: 'todo' };
const PRIORITY_LABEL: Record<Task['priority'], string> = { P0: 'Urgent', P1: 'Normal', P2: 'Low' };
type Filter = 'all' | 'overdue' | 'soon' | 'mine';
const BANNER_KEY = 'growth-center:samples-banner-dismissed';

const readDismissed = () => { try { return localStorage.getItem(BANNER_KEY) === '1'; } catch { return false; } };

const emptyDraft = (me: string): TaskDraft => ({ title: '', description: '', campaign_id: null, owner: me, due: null, status: 'todo', priority: 'P1', kpi: '', kpi_target: null });

export function TasksTab({ st, actions }: { st: AppState; actions: Actions }) {
  const { ws, asOf, s } = st;
  const [filter, setFilter] = useState<Filter>('all');
  const [owner, setOwner] = useState('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [focusOwner, setFocusOwner] = useState(false);
  const [creating, setCreating] = useState<TaskDraft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(readDismissed);
  const campaigns = useMemo(() => new Map(s.campaigns.map(c => [c.campaign_id, c.campaign_name])), [s.campaigns]);
  const names = peopleNames(st);
  const owners = [...new Set(ws.tasks.map(t => t.owner))].sort();
  const samples = ws.tasks.filter(t => t.label === 'Sample');

  const match: Record<Filter, (t: Task) => boolean> = {
    all: () => true, overdue: t => isOverdue(t, asOf), soon: t => dueWithin7(t, asOf), mine: t => t.owner === st.me,
  };
  const count = (f: Filter) => ws.tasks.filter(match[f]).length;
  const shown = ws.tasks.filter(t => match[filter](t) && (owner === 'all' || t.owner === owner))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.title.localeCompare(b.title));

  const patch = (id: string, p: Partial<TaskDraft>) => actions.mutateWs(w => patchTask(w, id, p, st.me));
  const remove = (t: Task) => {
    if (!confirm(`Delete task "${t.title}"?`)) return;
    actions.mutateWs(w => ({ ...w, tasks: w.tasks.filter(x => x.id !== t.id), activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: `Task deleted: ${t.title}` }] }));
    setOpenId(null);
  };
  const clearSamples = () => {
    if (!confirm(`Remove the ${samples.length} sample task${samples.length === 1 ? '' : 's'}? Tasks people created are kept.`)) return;
    actions.mutateWs(w => ({ ...w, tasks: w.tasks.filter(t => t.label !== 'Sample'), activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: `Sample tasks cleared (${samples.length})` }] }));
  };
  const dismiss = () => { setDismissed(true); try { localStorage.setItem(BANNER_KEY, '1'); } catch { /* blocked */ } };
  const create = () => {
    if (!creating) return;
    const problem = draftError(creating); if (problem) { setErr(problem); return; }
    actions.mutateWs(w => addTask(w, { ...creating, title: creating.title.trim() }, { by: 'user' }));
    setCreating(null); setErr(null);
  };
  const open = ws.tasks.find(t => t.id === openId) ?? null;

  return (
    <div className="panel card" data-testid="tasks-table">
      {samples.length > 0 && !dismissed && (
        <div className="banner" data-testid="samples-banner">
          <span>{samples.length} sample task{samples.length === 1 ? ' was' : 's were'} generated from the diagnosis</span>
          <button className="btn link-quiet" onClick={clearSamples} data-testid="clear-samples">Clear samples</button>
          <span className="spacer" /><button className="btn icon" aria-label="Dismiss" onClick={dismiss} data-testid="dismiss-samples">✕</button>
        </div>)}
      <div className="filterbar">
        <div className="seg" role="group" aria-label="Show">
          {(['all', 'overdue', 'soon', 'mine'] as Filter[]).map(f => (
            <button key={f} className={filter === f ? 'on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid={`filter-${f}`}
              title={f === 'overdue' ? `Deadlines are judged against the "Data up to" date (${asOf}), not today` : f === 'soon' ? 'Due in the next 7 days (from the "Data up to" date)' : f === 'mine' ? `Owned by ${st.me}` : undefined}>
              {f === 'all' ? 'All' : f === 'overdue' ? 'Overdue' : f === 'soon' ? 'Due soon' : 'Mine'}<span className="cnt">{count(f)}</span>
            </button>))}
        </div>
        {owners.length > 1 && <select value={owner} onChange={e => setOwner(e.target.value)} aria-label="Owner" data-testid="owner-filter">
          <option value="all">All owners</option>{owners.map(n => <option key={n} value={n}>{n}</option>)}</select>}
        <span className="spacer" />
        <AskButton about={{ section: 'manage-tasks', entities: [], asOf }} />
        <button className="btn primary" onClick={() => { setErr(null); setCreating(emptyDraft(st.me)); }} data-testid="new-task">New task</button>
      </div>

      <div className="lrows">
        {STATUSES.map(status => {
          const rows = shown.filter(t => t.status === status);
          return (
            <details key={status} className="lgroup" open={status !== 'done'} data-testid={`group-${status}`}>
              <summary>{STATUS_LABEL[status]} <span className="cnt">{rows.length}</span></summary>
              {rows.map(t => <TaskRow key={t.id} t={t} campaign={t.campaign_id ? campaigns.get(t.campaign_id) ?? t.campaign_id : null} overdue={isOverdue(t, asOf)}
                onOpen={() => { setFocusOwner(false); setOpenId(t.id); }} onCycle={() => patch(t.id, { status: NEXT[t.status] })}
                onOwner={() => { setFocusOwner(true); setOpenId(t.id); }} onDelete={() => remove(t)} />)}
              {!rows.length && <p className="empty" style={{ margin: '8px 4px' }}>Nothing here.</p>}
            </details>);
        })}
      </div>

      {open && <TaskDrawer t={open} st={st} names={names} focusOwner={focusOwner} onPatch={p => patch(open.id, p)} onDelete={() => remove(open)} onClose={() => setOpenId(null)} />}
      {creating && (
        <Drawer title="New task" onClose={() => { setCreating(null); setErr(null); }} testid="task-new-drawer">
          <TaskForm draft={creating} onChange={setCreating} campaigns={s.campaigns} names={names} err={err} saveLabel="Create task" onSave={create} onCancel={() => { setCreating(null); setErr(null); }} />
        </Drawer>)}
    </div>
  );
}

function TaskRow({ t, campaign, overdue, onOpen, onCycle, onOwner, onDelete }: { t: Task; campaign: string | null; overdue: boolean; onOpen: () => void; onCycle: () => void; onOwner: () => void; onDelete: () => void }) {
  return (
    <div className="lrow" role="button" tabIndex={0} onClick={onOpen} onKeyDown={e => { if (e.key === 'Enter') onOpen(); }}
      data-testid="task-row" data-by={t.created_by} data-status={t.status} data-sample={t.label === 'Sample' ? '1' : undefined}
      title={t.label === 'Sample' ? 'Sample task generated from the diagnosis when the workspace was created' : undefined}>
      <button className={`status-circle ${t.status}`} aria-label={`Status: ${STATUS_LABEL[t.status]} — click for ${STATUS_LABEL[NEXT[t.status]]}`} title={`${STATUS_LABEL[t.status]} → click for ${STATUS_LABEL[NEXT[t.status]]}`}
        onClick={e => { e.stopPropagation(); onCycle(); }} data-testid="status-circle" />
      <div className="lmain">
        <div className="lt"><span data-testid="task-title-text">{t.title}</span>{t.priority === 'P0' && <span className="urgent-dot" title="Urgent" aria-label="Urgent" />}</div>
        <div className="ls">{campaign ?? 'All campaigns'}</div>
      </div>
      <div className="lr" onClick={e => e.stopPropagation()}>
        <span className={`due ${overdue ? 'overdue' : ''}`} title={t.due ? `Due ${t.due}${overdue ? ' — overdue' : ''}` : 'No deadline'}>{shortDate(t.due)}</span>
        <span className="avatar" title={t.owner}>{initials(t.owner)}</span>
        <RowMenu testid="task-menu" items={[
          { label: 'Edit', onClick: onOpen, testid: 'task-edit' }, { label: 'Change owner', onClick: onOwner, testid: 'task-owner-menu' },
          { label: 'Delete', onClick: onDelete, testid: 'task-delete', danger: true }]} />
      </div>
    </div>
  );
}

function TaskDrawer({ t, st, names, focusOwner, onPatch, onDelete, onClose }: { t: Task; st: AppState; names: string[]; focusOwner: boolean; onPatch: (p: Partial<TaskDraft>) => void; onDelete: () => void; onClose: () => void }) {
  const [title, setTitle] = useState(t.title);
  const commitTitle = () => { const v = title.trim(); if (v && v !== t.title) onPatch({ title: v }); else setTitle(t.title); };
  const by = t.created_by === 'ai' ? 'the Copilot (confirmed by a person)' : t.created_by === 'seed' ? 'the diagnosis (sample task)' : 'a person';
  // created by + date is the first history entry (said once)
  const history = (t.history ?? [{ at: t.created_at, by: t.created_by, text: 'Created' }]).map((h, i) => (i === 0 ? { ...h, text: `Created by ${by}`, by: '' } : h));
  return (
    <Drawer testid="task-drawer" onClose={() => { commitTitle(); onClose(); }}
      title={<input value={title} onChange={e => setTitle(e.target.value)} onBlur={commitTitle} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} aria-label="Task title" data-testid="drawer-title" />}
      footer={<><span className="spacer" /><button className="btn danger" onClick={onDelete} data-testid="drawer-delete">Delete</button></>}>
      <div className="dfields">
        <span>Status</span><select value={t.status} onChange={e => onPatch({ status: e.target.value as TaskStatus })} data-testid="d-status">{STATUSES.map(x => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}</select>
        <span>Owner</span><input list="drawer-people" defaultValue={t.owner} key={`o-${t.owner}`} autoFocus={focusOwner} onBlur={e => { const v = e.target.value.trim(); if (v && v !== t.owner) onPatch({ owner: v }); }} data-testid="d-owner" />
        <span>Deadline</span><input type="date" value={t.due ?? ''} onChange={e => onPatch({ due: e.target.value || null })} data-testid="d-due" />
        <span>Campaign</span><select value={t.campaign_id ?? ''} onChange={e => onPatch({ campaign_id: e.target.value || null })} data-testid="d-campaign">
          <option value="">All campaigns</option>{st.s.campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select>
        <span>Priority</span><select value={t.priority} onChange={e => onPatch({ priority: e.target.value as Task['priority'] })} data-testid="d-priority">{(['P0', 'P1', 'P2'] as const).map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</select>
      </div>
      <datalist id="drawer-people">{names.map(n => <option key={n} value={n} />)}</datalist>
      <div className="dsection" data-testid="d-kpi">
        <h4>KPI<Info text="What tells us the task worked. Part of the plan, not the data." /></h4>
        <div className="dfields">
          <span>Measure</span><textarea rows={2} style={{ width: '100%', resize: 'vertical' }} defaultValue={t.kpi ?? ''} key={`k-${t.kpi}`} onBlur={e => { if (e.target.value !== (t.kpi ?? '')) onPatch({ kpi: e.target.value }); }} />
          <span>Target</span><input type="number" defaultValue={t.kpi_target ?? ''} key={`kt-${t.kpi_target}`} onBlur={e => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== (t.kpi_target ?? null) && (v === null || Number.isFinite(v))) onPatch({ kpi_target: v }); }} />
        </div>
      </div>
      <div className="dsection">
        <h4>Description</h4>
        <textarea rows={3} style={{ width: '100%' }} defaultValue={t.description} key={`d-${t.description}`} onBlur={e => { if (e.target.value !== t.description) onPatch({ description: e.target.value }); }} data-testid="d-description" />
      </div>
      {t.evidence && <div className="dsection" data-testid="task-evidence"><h4>Evidence</h4><p>{t.evidence}</p></div>}
      <div className="dsection" data-testid="d-history">
        <h4>History</h4>
        <ul className="timeline">{[...history].reverse().map((h, i) => <li key={i}><div>{h.text}</div><div className="when">{when(h.at)}{h.by ? ` · ${h.by}` : ''}</div></li>)}</ul>
      </div>
    </Drawer>
  );
}
