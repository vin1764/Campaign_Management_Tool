import type { Task, TaskDraft, TaskStatus } from '../../engine/workspace';

const STATUSES: TaskStatus[] = ['todo', 'doing', 'done'];

/** The one task form, used by Manage → Tasks and by every "Create task" button (Diagnose, Copilot). */
export function TaskForm({ draft, onChange, campaigns, names, err, saveLabel, onSave, onCancel, heading }: {
  draft: TaskDraft; onChange: (d: TaskDraft) => void; campaigns: { campaign_id: string; campaign_name: string }[]; names: string[];
  err: string | null; saveLabel: string; onSave: () => void; onCancel: () => void; heading?: string;
}) {
  const set = (p: Partial<TaskDraft>) => onChange({ ...draft, ...p });
  return (
    <div className="panel" style={{ background: '#fbfcfd' }} data-testid="task-form">
      {heading && <h3 style={{ marginBottom: 8 }}>{heading}</h3>}
      {err && !fieldOf(err) && <div className="msg err">{err}</div>}
      <div className="form-grid">
        <label className="wide">Title<input value={draft.title} onChange={e => set({ title: e.target.value })} autoFocus data-testid="task-title" />{err && fieldOf(err) === 'title' && <span className="field-error">{err}</span>}</label>
        <label>Owner<input list="people-list" value={draft.owner} onChange={e => set({ owner: e.target.value })} data-testid="task-owner" />{err && fieldOf(err) === 'owner' && <span className="field-error">{err}</span>}</label>
        <label>Deadline<input type="date" value={draft.due ?? ''} onChange={e => set({ due: e.target.value || null })} data-testid="task-due" /></label>
        <label>Status<select value={draft.status} onChange={e => set({ status: e.target.value as TaskStatus })}>{STATUSES.map(x => <option key={x}>{x}</option>)}</select></label>
        <label>Priority<select value={draft.priority} onChange={e => set({ priority: e.target.value as Task['priority'] })}>{['P0', 'P1', 'P2'].map(x => <option key={x}>{x}</option>)}</select></label>
        <label>Campaign<select value={draft.campaign_id ?? ''} onChange={e => set({ campaign_id: e.target.value || null })} data-testid="task-campaign">
          <option value="">— none —</option>{campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
        <label className="wide">KPI (what tells us it worked)<input value={draft.kpi ?? ''} onChange={e => set({ kpi: e.target.value })} data-testid="task-kpi" /></label>
        <label>KPI target value<input type="number" value={draft.kpi_target ?? ''} onChange={e => set({ kpi_target: e.target.value === '' ? null : Number(e.target.value) })} />{err && fieldOf(err) === 'kpi' && <span className="field-error">{err}</span>}</label>
        <label className="wide">Description<input value={draft.description} onChange={e => set({ description: e.target.value })} /></label>
      </div>
      {draft.evidence && <p className="hint">Evidence: {draft.evidence}</p>}
      <datalist id="people-list">{names.map(n => <option key={n} value={n} />)}</datalist>
      <div className="form-actions">
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn primary" onClick={onSave} data-testid="task-save">{saveLabel}</button>
      </div>
    </div>
  );
}

/** which field a validation message belongs to (shown directly under that field) */
function fieldOf(err: string): 'title' | 'owner' | 'kpi' | null {
  return /title/i.test(err) ? 'title' : /owner/i.test(err) ? 'owner' : /KPI target/i.test(err) ? 'kpi' : null;
}
