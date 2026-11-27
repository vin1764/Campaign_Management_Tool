// Manage → Tasks, a list in the Linear / Asana pattern: one line per task, grouped by status, a status circle that
// cycles todo → doing → done, the campaign as the only muted line, due date + owner avatar + "⋯" on the right.
// Clicking a row opens a drawer that holds every field, the evidence and the history. Presentation only.
import { KPI_METRICS, kpiMeta, kpiProgress, kpiValue, withBaseline, type KpiProgress } from '../../engine/taskKpi';
import { fmt } from '../../ui/format';
import { useMemo, useState } from 'react';
import { addTask, patchTask, type Task, type TaskDraft, type TaskStatus } from '../../engine/workspace';
import type { Actions, AppState } from '../../state/useApp';
import { draftError, dueWithin7, isOverdue } from '../../state/taskFilters';
import { taskCategories } from '../../engine/plan';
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
  const [category, setCategory] = useState('all');
  const cats = useMemo(() => taskCategories(st.plan), [st.plan]);
  const [view, setView] = useState<'list' | 'board'>('list');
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
  const shown = ws.tasks.filter(t => match[filter](t) && (owner === 'all' || t.owner === owner) && (category === 'all' || (t.category ?? '') === category))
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
    actions.mutateWs(w => addTask(w, withBaseline({ ...creating, title: creating.title.trim() }, st.ds, st.s), { by: 'user' }));
    setCreating(null); setErr(null);
  };
  const open = ws.tasks.find(t => t.id === openId) ?? null;

  return (
    <div className="panel card" data-testid="tasks-table">
      {samples.length > 0 && !dismissed && (
        <div className="banner" data-testid="samples-banner">
          <span>Sample tasks were generated from the diagnosis</span>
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
        {ws.tasks.some(t => t.category) && <select value={category} onChange={e => setCategory(e.target.value)} aria-label="Category" data-testid="category-filter">
          <option value="all">All categories</option>{cats.filter(c => ws.tasks.some(t => t.category === c.id)).map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>}
        <div className="seg" role="group" aria-label="View"><button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} data-testid="view-list">List</button><button className={view === 'board' ? 'on' : ''} onClick={() => setView('board')} data-testid="view-board">Board</button></div>
        <span className="spacer" />
        <AskButton about={{ section: 'manage-tasks', entities: [], asOf }} />
        <button className="btn primary" onClick={() => { setErr(null); setCreating(emptyDraft(st.me)); }} data-testid="new-task">New task</button>
      </div>

      <SummaryStrip st={st} owner={owner} onOwner={setOwner} />
      {view === 'board' ? (
        <div className="board" data-testid="task-board">{STATUSES.map(status => {
          const rows = shown.filter(t => t.status === status);
          return (
            <div key={status} className="board-col" data-testid={`col-${status}`}>
              <div className="board-head">{STATUS_LABEL[status]} <span className="cnt">{rows.length}</span></div>
              {rows.map(t => <TaskRow key={t.id} t={t} campaign={t.campaign_id ? campaigns.get(t.campaign_id) ?? t.campaign_id : null} overdue={isOverdue(t, asOf)}
                onOpen={() => { setFocusOwner(false); setOpenId(t.id); }} onCycle={() => patch(t.id, { status: NEXT[t.status] })}
                onOwner={() => { setFocusOwner(true); setOpenId(t.id); }} onDelete={() => remove(t)} />)}
            </div>);
        })}</div>
      ) : (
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
      </div>)}

      <details className="more more-line" data-testid="recent-activity">
        <summary>Recent activity</summary>
        <ul className="timeline" style={{ marginTop: 8 }}>{[...ws.activity].reverse().slice(0, 12).map((a, i) => <li key={i}><div>{a.text}</div><div className="when">{when(a.at)}{a.by === 'ai' ? ' · Copilot' : a.by === 'seed' ? ' · sample' : ''}</div></li>)}</ul>
      </details>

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
  const progress = kpiProgress(st.ds, st.s, t, st.pc);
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
        <span>Category</span><select value={t.category ?? ''} onChange={e => onPatch({ category: e.target.value || null })} data-testid="d-category">
          <option value="">None</option>{taskCategories(st.plan).map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        <span>Priority</span><select value={t.priority} onChange={e => onPatch({ priority: e.target.value as Task['priority'] })} data-testid="d-priority">{(['P0', 'P1', 'P2'] as const).map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</select>
      </div>
      <datalist id="drawer-people">{names.map(n => <option key={n} value={n} />)}</datalist>
      <div className="dsection" data-testid="d-kpi">
        <h4>KPI<Info text="The metric this task should move. Its value when the task was created is the baseline; 'now' is recomputed from the data (with every data edit). The target is part of the plan, not the data." /></h4>
        {progress && <KpiBar p={progress} />}
        <div className="dfields">
          <span>Metric</span><select value={t.kpi_metric?.metric ?? ''} data-testid="d-kpi-metric"
            onChange={e => { const m = e.target.value; if (!m) { onPatch({ kpi_metric: null, kpi_baseline: null }); return; } const ref = { metric: m, campaign_id: t.campaign_id }; onPatch({ kpi_metric: ref, kpi_baseline: kpiValue(st.ds, st.s, ref, st.pc), kpi_baseline_at: st.asOf }); }}>
            <option value="">None</option>{KPI_METRICS.map(m => <option key={m} value={m}>{kpiMeta(m)?.label ?? m}</option>)}
            {st.plan.bets.flatMap(b => b.indicators.map(i => <option key={i.id} value={`ind:${i.id}`}>{`${b.name}: ${i.label}`}</option>))}</select>
          <span>Target{progress?.unit === 'share' ? ' (%)' : progress?.unit === 'inr' ? ' (₹)' : ''}</span><input type="number" defaultValue={t.kpi_target == null ? '' : progress?.unit === 'share' ? Math.round(t.kpi_target * 1000) / 10 : t.kpi_target} key={`kt-${t.kpi_target}`} data-testid="d-kpi-target"
            onBlur={e => { const raw = e.target.value === '' ? null : Number(e.target.value); const v = raw == null ? null : progress?.unit === 'share' ? raw / 100 : raw; if (v !== (t.kpi_target ?? null) && (v === null || Number.isFinite(v))) onPatch({ kpi_target: v }); }} />
          <span>Note</span><textarea rows={2} style={{ width: '100%', resize: 'vertical' }} defaultValue={t.kpi ?? ''} key={`k-${t.kpi}`} onBlur={e => { if (e.target.value !== (t.kpi ?? '')) onPatch({ kpi: e.target.value }); }} />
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

const fmtKpi = (v: number | null, unit: KpiProgress['unit']) => (v == null ? 'n/a' : fmt(v, unit === 'share' ? 'pct1' : unit === 'inr' ? 'inr' : 'int'));

/** baseline → now → target, with "KPI met" when the target is reached */
function KpiBar({ p }: { p: KpiProgress }) {
  const span = p.target != null && p.baseline != null && p.target !== p.baseline ? (p.now == null ? 0 : (p.now - p.baseline) / (p.target - p.baseline)) : null;
  return (
    <div className="kpi-progress" data-testid="kpi-progress">
      <div className="kpi-line"><span className="kpi-label">{p.label}</span>{p.met && <span className="status met" data-testid="kpi-met">KPI met</span>}</div>
      <div className="kpi-nums">
        <span title={p.baselineAt ? `When the task was created (data up to ${p.baselineAt})` : 'When the task was created'}>Baseline <b data-testid="kpi-baseline">{fmtKpi(p.baseline, p.unit)}</b></span>
        <span>→ Now <b data-testid="kpi-now" className={p.gain == null || p.gain === 0 ? '' : p.gain > 0 ? 'up' : 'down'}>{fmtKpi(p.now, p.unit)}</b></span>
        <span>→ Target <b>{p.target == null ? 'not set' : fmtKpi(p.target, p.unit)}</b></span>
      </div>
      {span != null && <div className="kpi-track"><i style={{ width: `${Math.max(0, Math.min(1, span)) * 100}%` }} /></div>}
    </div>
  );
}

/** one line: KPIs tracked / met / improving, then the open tasks per owner (click to filter) */
function SummaryStrip({ st, owner, onOwner }: { st: AppState; owner: string; onOwner: (o: string) => void }) {
  const open = st.ws.tasks.filter(t => t.status !== 'done');
  const prog = st.ws.tasks.map(t => kpiProgress(st.ds, st.s, t, st.pc)).filter((x): x is KpiProgress => !!x);
  const byOwner = [...open.reduce((m, t) => m.set(t.owner, (m.get(t.owner) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  return (
    <div className="summary-strip" data-testid="task-summary">
      <span title="Tasks that name a KPI: its value when the task was created (baseline) and now, from the data. Open a task to see its KPI.">Task KPIs tracked <b>{prog.length}</b></span>
      <span title="Tasks whose KPI has reached its target">met <b data-testid="kpi-met-count">{prog.filter(p => p.met).length}</b></span>
      <span title="KPI better than its baseline">improving <b>{prog.filter(p => (p.gain ?? 0) > 0).length}</b></span>
      <span className="spacer" />
      <span className="by-owner" data-testid="by-owner">{byOwner.map(([o, n]) => (
        <button key={o} className={`owner-chip ${owner === o ? 'on' : ''}`} title={`${o}: ${n} open — click to show only theirs`} onClick={() => onOwner(owner === o ? 'all' : o)}>
          <span className="avatar">{initials(o)}</span>{n}</button>))}</span>
    </div>
  );
}
