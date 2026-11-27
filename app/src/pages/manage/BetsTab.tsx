import { useRef, useState } from 'react';
import { importBets, readBetRecords, replaceDraftBets, type BetsImport } from '../../engine/betsImport';
import { BET_KPIS, betKpiValue, kpiDef, suggestBetStatus, validateBet, type Bet, type BetStatus } from '../../engine/bets';
import { uid } from '../../engine/uid';
import type { Actions, AppState } from '../../state/useApp';
import { fmt } from '../../ui/format';
import { peopleNames } from '../../ui/nav';
import { Num } from '../../ui/Num';
import { askCopilot } from '../../ui/ask';
import { AskButton } from '../../ui/AskButton';
import { Drawer, Info, RowMenu } from '../../ui/layout';
import { initials } from '../../ui/listFormat';
import { PlanBets } from './PlanBets';

const STATUSES: BetStatus[] = ['draft', 'running', 'scaled', 'changed', 'stopped'];
const blank = (me: string): Bet => ({ id: '', name: '', hypothesis: '', owner: me, budget_inr: null, campaign_ids: [], kpi: 'show_up_rate', kpi_target: null,
  holdout: '', expected_lift: '', thresholds: { scale: null, change: null, stop: null }, status: 'draft', notes: '', created_at: '' });

/** KPI values in their natural unit: shares are entered and shown as %. */
const toInput = (v: number | null, unit: string) => (v == null ? '' : unit === 'share' ? String(Math.round(v * 1000) / 10) : String(v));
const fromInput = (s: string, unit: string) => (s.trim() === '' ? null : unit === 'share' ? Number(s) / 100 : Number(s));
const show = (v: number | null, unit: string) => fmt(v, unit === 'share' ? 'pct1' : unit === 'inr' ? 'inr' : 'int');

export function BetsTab({ st, actions }: { st: AppState; actions: Actions }) {
  return <div className="grid12"><PlanBets st={st} actions={actions} /><TeamBets st={st} actions={actions} /></div>;
}

/** the team's own experiments (beyond the plan's five bets); the old placeholder drafts are hidden — the plan replaced them */
function TeamBets({ st, actions }: { st: AppState; actions: Actions }) {
  const bets = (st.ws.bets ?? []).filter(b => b.label !== 'Sample');
  const [edit, setEdit] = useState<Bet | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [imp, setImp] = useState<(BetsImport & { fileName: string; fileError: string | null }) | null>(null);
  const onFile = async (f?: File) => {
    if (!f) return;
    const { records, error } = readBetRecords(await f.text());
    setImp({ ...(error ? { bets: [], errors: [], warnings: [] } : importBets(records, st.s)), fileName: f.name, fileError: error });
  };
  const confirmImport = () => {
    if (!imp || imp.fileError || imp.errors.length) return;
    const drafts = (st.ws.bets ?? []).filter(b => b.label === 'Sample').length;
    actions.mutateWs(w => ({ ...w, bets: replaceDraftBets(w.bets ?? [], imp.bets), activity: [...w.activity, log(`Bets imported from ${imp.fileName}: ${imp.bets.length} added${drafts ? `, ${drafts} placeholder draft${drafts === 1 ? '' : 's'} replaced` : ''}`)] }));
    setImp(null);
  };
  const [err, setErr] = useState<string[]>([]);
  const names = peopleNames(st);
  const campaignName = new Map(st.s.campaigns.map(c => [c.campaign_id, c.campaign_name]));

  const log = (text: string) => ({ at: new Date().toISOString(), by: 'user' as const, text });
  const save = () => {
    if (!edit) return;
    const problems = validateBet(edit);
    if (problems.length) { setErr(problems); return; }
    const isNew = !edit.id;
    const b: Bet = isNew ? { ...edit, id: uid('B'), created_at: new Date().toISOString() } : edit;
    actions.mutateWs(w => ({ ...w, bets: isNew ? [...(w.bets ?? []), b] : (w.bets ?? []).map(x => (x.id === b.id ? b : x)), activity: [...w.activity, log(`Bet ${isNew ? 'added' : 'edited'}: ${b.name}`)] }));
    setEdit(null); setErr([]);
  };
  const setStatus = (b: Bet, status: BetStatus) => actions.mutateWs(w => ({ ...w, bets: (w.bets ?? []).map(x => (x.id === b.id ? { ...x, status } : x)), activity: [...w.activity, log(`Bet "${b.name}" → ${status}`)] }));
  const remove = (b: Bet) => { if (confirm(`Delete bet "${b.name}"?`)) actions.mutateWs(w => ({ ...w, bets: (w.bets ?? []).filter(x => x.id !== b.id), activity: [...w.activity, log(`Bet deleted: ${b.name}`)] })); };

  const open = bets.find(b => b.id === openId) ?? null;
  return (
    <div className="panel card span6" data-testid="bets">
      <header className="card-header"><div className="ch-text"><h3>Team experiments<Info text="Your own experiments beyond the plan's five bets. Each names a KPI the engine computes; its current value is compared with your scale / change / stop thresholds. Hypotheses, budgets, thresholds and expected lift are assumptions." /></h3></div>
        <div className="ch-actions"><AskButton about={{ section: 'manage-bets', entities: [], asOf: st.asOf }} />
          <button className="btn" onClick={() => file.current?.click()} data-testid="import-bets">Import bets</button>
          <input ref={file} type="file" accept=".csv,.json,text/csv,application/json" hidden data-testid="import-bets-input" onChange={e => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="btn primary" onClick={() => { setErr([]); setEdit(blank(st.me)); }} data-testid="new-bet">New bet</button></div></header>
      <div className="lrows">
        {bets.map(b => {
          const def = kpiDef(b.kpi);
          const cur = betKpiValue(st.s, b);
          return (
            <div key={b.id} className="lrow" role="button" tabIndex={0} onClick={() => setOpenId(b.id)} onKeyDown={e => { if (e.key === 'Enter') setOpenId(b.id); }}
              data-testid="bet-card" data-sample={b.label === 'Sample' ? '1' : undefined} title={b.label === 'Sample' ? 'Placeholder draft — replace it with your own bet' : undefined}>
              <div className="lmain"><div className="lt"><span>{b.name}</span></div>
                <div className="ls">{def.label}{b.kpi_target != null ? ` · target ${show(b.kpi_target, def.unit)}` : ''}</div></div>
              <div className="lr" onClick={e => e.stopPropagation()}>
                <span className="n" style={{ minWidth: 64, textAlign: 'right' }} title={`${def.label} at ${st.asOf}`}><span className="hint">now </span>{cur.value == null ? <span className="hint">n/a</span> : show(cur.value, def.unit)}</span>
                <span className="hint" style={{ minWidth: 56, textAlign: 'right' }}>{b.status}</span>
                <span className="avatar" title={b.owner}>{initials(b.owner)}</span>
                <RowMenu testid="bet-menu" items={[{ label: 'Edit', onClick: () => { setErr([]); setEdit(b); } },
                  { label: 'Ask Copilot', onClick: () => askCopilot({ about: { section: 'manage-bets', entities: [{ kind: 'bet', id: b.id, label: b.name }], asOf: st.asOf } }), testid: 'bet-ask' },
                  { label: 'Delete', onClick: () => remove(b), danger: true }]} />
              </div>
            </div>);
        })}
        {!bets.length && <p className="empty">No team experiments yet. The plan's five bets are on the left.</p>}
      </div>
      {open && !edit && <BetDrawer b={open} st={st} campaignName={campaignName} onEdit={() => { setErr([]); setEdit(open); }} onStatus={x => setStatus(open, x)} onDelete={() => { remove(open); setOpenId(null); }} onClose={() => setOpenId(null)} />}
      {imp && (
        <Drawer testid="import-drawer" title={`Import bets: ${imp.fileName}`} onClose={() => setImp(null)}
          footer={<><button className="btn" onClick={() => setImp(null)}>Cancel</button><span className="spacer" />
            <button className="btn primary" disabled={!!imp.fileError || imp.errors.length > 0 || !imp.bets.length} onClick={confirmImport} data-testid="import-confirm">
              {`Add ${imp.bets.length} bet${imp.bets.length === 1 ? '' : 's'}${(st.ws.bets ?? []).some(b => b.label === 'Sample') ? ' and replace the drafts' : ''}`}</button></>}>
          {imp.fileError && <p className="field-error" data-testid="import-error">{imp.fileError}</p>}
          {imp.errors.length > 0 && <div className="dsection" data-testid="import-errors"><h4>Fix these first ({imp.errors.length})</h4>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{imp.errors.map((e, i) => <li key={i}>Row {e.row}, {e.field}: {e.message}</li>)}</ul></div>}
          {imp.warnings.length > 0 && <div className="dsection"><h4>Check</h4><ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{imp.warnings.map((e, i) => <li key={i}>Row {e.row}, {e.field}: {e.message}</li>)}</ul></div>}
          {!imp.fileError && imp.bets.length > 0 && <div className="dsection" data-testid="import-preview"><h4>Preview</h4>
            <table className="grid"><thead><tr><th>Name</th><th>KPI</th><th className="r">Target</th><th>Owner</th><th>Status</th></tr></thead>
              <tbody>{imp.bets.map(b => { const d = kpiDef(b.kpi); return <tr key={b.id}><td>{b.name || <span className="hint">(no name)</span>}</td><td>{d.label}</td><td className="r">{show(b.kpi_target, d.unit)}</td><td>{b.owner}</td><td>{b.status}</td></tr>; })}</tbody></table></div>}
          <p className="hint">Template and the list of KPI ids: docs/bets-template.csv and docs/bets-template.md in the repository.</p>
        </Drawer>)}
      {edit && <Drawer testid="bet-drawer-edit" title={edit.id ? `Edit: ${edit.name}` : 'New bet'} onClose={() => { setEdit(null); setErr([]); }}>
        <BetForm b={edit} onChange={setEdit} err={err} names={names} campaigns={st.s.campaigns} onSave={save} onCancel={() => { setEdit(null); setErr([]); }} /></Drawer>}
    </div>
  );
}

function BetDrawer({ b, st, campaignName, onEdit, onStatus, onDelete, onClose }: { b: Bet; st: AppState; campaignName: Map<string, string>; onEdit: () => void; onStatus: (s: BetStatus) => void; onDelete: () => void; onClose: () => void }) {
  const def = kpiDef(b.kpi);
  const cur = betKpiValue(st.s, b);
  const sug = suggestBetStatus(cur.value, b);
  return (
    <Drawer testid="bet-drawer" title={b.name} onClose={onClose}
      footer={<><button className="btn" onClick={onEdit} data-testid="bet-edit">Edit</button><span className="spacer" /><button className="btn danger" onClick={onDelete}>Delete</button></>}>
      <p style={{ margin: 0 }}>{b.hypothesis || <span className="hint">No hypothesis yet.</span>}</p>
      <div className="dfields">
        <span>Status</span><select value={b.status} onChange={e => onStatus(e.target.value as BetStatus)} data-testid="bet-status">{STATUSES.map(x => <option key={x}>{x}</option>)}</select>
        <span>Owner</span><span>{b.owner}</span>
        <span>Budget</span><span>{b.budget_inr == null ? <span className="hint">not set</span> : <Num v={b.budget_inr} f="inr" kind="assumption" />}</span>
        <span>Campaigns</span><span>{b.campaign_ids.length ? b.campaign_ids.map(id => campaignName.get(id) ?? `${id} (not in this dataset)`).join(', ') : <span className="hint">all campaigns</span>}</span>
        <span>KPI</span><span>{def.label} · {def.better} is better</span>
        <span>KPI now ({st.asOf})</span><span data-testid="bet-kpi-now">{cur.value == null ? <span className="hint">not measurable yet</span> : <span className="n">{show(cur.value, def.unit)}</span>}{b.kpi_target != null && <span className="hint"> · target {show(b.kpi_target, def.unit)}</span>}</span>
        <span>Thresholds</span><span>{(['scale', 'change', 'stop'] as const).map(k => <span key={k} style={{ marginRight: 10 }}>{k}: {b.thresholds[k] == null ? '—' : show(b.thresholds[k], def.unit)}</span>)}</span>
        <span>Holdout</span><span>{b.holdout || <span className="hint">—</span>}</span>
        <span>Expected lift</span><span>{b.expected_lift || <span className="hint">—</span>}</span>
      </div>
      {b.status === 'running' ? <div className={`msg ${sug.suggestion === 'stop' ? 'err' : sug.suggestion === 'scale' ? 'ok' : 'info'}`} data-testid="bet-suggestion">Suggested: <b>{sug.suggestion}</b> — {sug.reason}</div>
        : <p className="hint">Set the status to "running" to get a suggestion from the thresholds.</p>}
    </Drawer>
  );
}

function BetForm({ b, onChange, err, names, campaigns, onSave, onCancel }: {
  b: Bet; onChange: (b: Bet) => void; err: string[]; names: string[]; campaigns: { campaign_id: string; campaign_name: string }[]; onSave: () => void; onCancel: () => void;
}) {
  const unit = kpiDef(b.kpi).unit;
  const set = (p: Partial<Bet>) => onChange({ ...b, ...p });
  return (
    <div data-testid="bet-form">
      {err.length > 0 && <div className="msg err">{err.map(e => <div key={e}>{e}</div>)}</div>}
      <div className="form-grid">
        <label className="wide">Name<input value={b.name} onChange={e => set({ name: e.target.value })} data-testid="bet-name" /></label>
        <label>Owner<input list="bet-people" value={b.owner} onChange={e => set({ owner: e.target.value })} /></label>
        <label>Status<select value={b.status} onChange={e => set({ status: e.target.value as BetStatus })}>{STATUSES.map(x => <option key={x}>{x}</option>)}</select></label>
        <label className="wide">Hypothesis<input value={b.hypothesis} onChange={e => set({ hypothesis: e.target.value })} /></label>
        <label>Budget (₹)<input type="number" min={0} value={b.budget_inr ?? ''} onChange={e => set({ budget_inr: e.target.value === '' ? null : Number(e.target.value) })} /></label>
        <label className="wide">KPI<select value={b.kpi} onChange={e => set({ kpi: e.target.value as Bet['kpi'] })} data-testid="bet-kpi">{BET_KPIS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
        <label>KPI target {unit === 'share' ? '(%)' : unit === 'inr' ? '(₹)' : ''}<input type="number" value={toInput(b.kpi_target, unit)} onChange={e => set({ kpi_target: fromInput(e.target.value, unit) })} /></label>
        {(['scale', 'change', 'stop'] as const).map(k => (
          <label key={k}>{k} threshold {unit === 'share' ? '(%)' : unit === 'inr' ? '(₹)' : ''}<input type="number" value={toInput(b.thresholds[k], unit)} onChange={e => set({ thresholds: { ...b.thresholds, [k]: fromInput(e.target.value, unit) } })} data-testid={`bet-${k}`} /></label>))}
        <label className="wide">Holdout group<input value={b.holdout} onChange={e => set({ holdout: e.target.value })} /></label>
        <label className="wide">Expected lift (assumption)<input value={b.expected_lift} onChange={e => set({ expected_lift: e.target.value })} /></label>
        <label className="wide">Notes<input value={b.notes} onChange={e => set({ notes: e.target.value })} /></label>
      </div>
      <div style={{ marginTop: 8 }}>
        <span className="label">Linked campaigns (none = all)</span>
        <div className="row">{campaigns.map(c => (
          <label key={c.campaign_id} className="row" style={{ gap: 4 }}>
            <input type="checkbox" checked={b.campaign_ids.includes(c.campaign_id)} onChange={e => set({ campaign_ids: e.target.checked ? [...b.campaign_ids, c.campaign_id] : b.campaign_ids.filter(x => x !== c.campaign_id) })} data-testid={`bet-campaign-${c.campaign_id}`} />{c.campaign_name}
          </label>))}</div>
      </div>
      <datalist id="bet-people">{names.map(n => <option key={n} value={n} />)}</datalist>
      <div className="form-actions">
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn primary" onClick={onSave} data-testid="bet-save">Save bet</button>
      </div>
    </div>
  );
}
