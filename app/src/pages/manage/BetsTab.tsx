import { useState } from 'react';
import { BET_KPIS, betKpiValue, kpiDef, suggestBetStatus, validateBet, type Bet, type BetStatus } from '../../engine/bets';
import { uid } from '../../engine/uid';
import type { Actions, AppState } from '../../state/useApp';
import { fmt } from '../../ui/format';
import { peopleNames } from '../../ui/nav';
import { Mark, Num } from '../../ui/Num';

const STATUSES: BetStatus[] = ['draft', 'running', 'scaled', 'changed', 'stopped'];
const blank = (me: string): Bet => ({ id: '', name: '', hypothesis: '', owner: me, budget_inr: null, campaign_ids: [], kpi: 'show_up_rate', kpi_target: null,
  holdout: '', expected_lift: '', thresholds: { scale: null, change: null, stop: null }, status: 'draft', notes: '', created_at: '' });

/** KPI values in their natural unit: shares are entered and shown as %. */
const toInput = (v: number | null, unit: string) => (v == null ? '' : unit === 'share' ? String(Math.round(v * 1000) / 10) : String(v));
const fromInput = (s: string, unit: string) => (s.trim() === '' ? null : unit === 'share' ? Number(s) / 100 : Number(s));
const show = (v: number | null, unit: string) => fmt(v, unit === 'share' ? 'pct1' : unit === 'inr' ? 'inr' : 'int');

export function BetsTab({ st, actions }: { st: AppState; actions: Actions }) {
  const bets = st.ws.bets ?? [];
  const [edit, setEdit] = useState<Bet | null>(null);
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

  return (
    <div data-testid="bets">
      <div className="panel">
        <header>
          <h3>Bets &amp; experiments</h3>
          <span className="hint">Each bet names a KPI the engine computes; its current value is compared with your scale / change / stop thresholds. Hypotheses, budgets, thresholds and expected lift are assumptions<Mark kind="assumption" />.</span>
          <span className="spacer" />
          <button className="btn primary" onClick={() => { setErr([]); setEdit(blank(st.me)); }} data-testid="new-bet">New bet</button>
        </header>
        {edit && <BetForm b={edit} onChange={setEdit} err={err} names={names} campaigns={st.s.campaigns} onSave={save} onCancel={() => { setEdit(null); setErr([]); }} />}
      </div>
      <div className="cards2">
        {bets.map(b => {
          const def = kpiDef(b.kpi);
          const cur = betKpiValue(st.s, b);
          const sug = suggestBetStatus(cur.value, b);
          return (
            <div className="panel" key={b.id} data-testid="bet-card">
              <header>
                {b.label === 'Sample' && <span className="badge sample">Sample</span>}
                <h3>{b.name}</h3><span className="spacer" />
                <select value={b.status} onChange={e => setStatus(b, e.target.value as BetStatus)} data-testid="bet-status">{STATUSES.map(x => <option key={x}>{x}</option>)}</select>
              </header>
              <p style={{ margin: '0 0 6px' }}>{b.hypothesis || <span className="hint">No hypothesis yet.</span>}</p>
              <table className="grid"><tbody>
                <tr><td>Owner</td><td>{b.owner}</td></tr>
                <tr><td>Budget</td><td>{b.budget_inr == null ? <span className="hint">not set</span> : <Num v={b.budget_inr} f="inr" kind="assumption" />}</td></tr>
                <tr><td>Campaigns</td><td>{b.campaign_ids.length ? b.campaign_ids.map(id => campaignName.get(id) ?? `${id} (not in this dataset)`).join(', ') : <span className="hint">all campaigns</span>}</td></tr>
                <tr><td>KPI</td><td>{def.label} · {def.better} is better</td></tr>
                <tr><td>KPI now ({st.asOf})</td><td data-testid="bet-kpi-now">{cur.value == null ? <span className="hint">not measurable yet<Mark kind="data" note="the data can't produce this KPI at this date" /></span>
                  : <span className="n">{show(cur.value, def.unit)}<Mark kind="data" /></span>}{b.kpi_target != null && <span className="hint"> · target {show(b.kpi_target, def.unit)}<Mark kind="assumption" /></span>}</td></tr>
                <tr><td>Thresholds</td><td>{(['scale', 'change', 'stop'] as const).map(k => <span key={k} style={{ marginRight: 10 }}>{k}: {b.thresholds[k] == null ? '—' : show(b.thresholds[k], def.unit)}</span>)}<Mark kind="assumption" /></td></tr>
                <tr><td>Holdout</td><td>{b.holdout || <span className="hint">—</span>}</td></tr>
                <tr><td>Expected lift</td><td>{b.expected_lift || <span className="hint">—</span>} <Mark kind="assumption" /></td></tr>
              </tbody></table>
              {b.status === 'running' && <div className={`msg ${sug.suggestion === 'stop' ? 'err' : sug.suggestion === 'scale' ? 'ok' : 'info'}`} style={{ marginTop: 8 }} data-testid="bet-suggestion">
                Suggested: <b>{sug.suggestion}</b> — {sug.reason}</div>}
              {b.status !== 'running' && <p className="hint">Set the status to “running” to get a suggestion from the thresholds.</p>}
              <div className="row"><button className="btn small" onClick={() => { setErr([]); setEdit(b); }}>Edit</button><button className="btn small danger" onClick={() => remove(b)}>Delete</button></div>
            </div>);
        })}
        {!bets.length && <div className="panel empty">No bets yet.</div>}
      </div>
    </div>
  );
}

function BetForm({ b, onChange, err, names, campaigns, onSave, onCancel }: {
  b: Bet; onChange: (b: Bet) => void; err: string[]; names: string[]; campaigns: { campaign_id: string; campaign_name: string }[]; onSave: () => void; onCancel: () => void;
}) {
  const unit = kpiDef(b.kpi).unit;
  const set = (p: Partial<Bet>) => onChange({ ...b, ...p });
  return (
    <div className="panel" style={{ background: '#fbfcfd' }} data-testid="bet-form">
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
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={onSave} data-testid="bet-save">Save bet</button>
        <button className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
