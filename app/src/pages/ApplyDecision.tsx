// The confirm sheet behind a decision pill: what applying it does to the PLAN (never the data), then Apply.
// Invest more opens a pre-filled budget move (from the most expensive campaign with planned budget left).
import { useMemo, useState } from 'react';
import { applyDecision, plannedOf, previewDecision, type Decision } from '../engine/decisions';
import type { Flag, Recommendation } from '../engine/insights';
import type { Actions, AppState } from '../state/useApp';
import { fmt } from '../ui/format';
import { decisionLabel } from '../ui/glossary';
import { Drawer } from '../ui/layout';

export function ApplyDecisionSheet({ st, actions, rec, flags, onClose, onDone }: { st: AppState; actions: Actions; rec: Recommendation; flags: Flag[]; onClose: () => void; onDone: (msg: string) => void }) {
  const { s, ws } = st;
  const c = s.campaigns.find(x => x.campaign_id === rec.campaign_id)!;
  // sources with planned budget left (planned − spent), most expensive first
  const sources = useMemo(() => s.campaigns.filter(x => x.campaign_id !== c.campaign_id).map(x => ({ x, spare: plannedOf(ws, s, x.campaign_id) - Math.max(0, x.spend), cost: s.phase === 'pre-event' ? x.cpr : x.cpv }))
    .filter(o => o.spare > 0).sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0)), [s, ws, c.campaign_id]);
  const [from, setFrom] = useState(sources[0]?.x.campaign_id ?? '');
  const spare = sources.find(o => o.x.campaign_id === from)?.spare ?? 0;
  const [amount, setAmount] = useState(String(Math.min(10000, Math.floor(spare))));
  const move = rec.decision === 'SCALE' ? { from, amount: Number(amount) } : undefined;
  const pv = previewDecision(ws, s, { rec, flags, owner: c.owner_name || st.me, move });
  const apply = () => {
    try {
      const r = applyDecision(ws, s, { rec, flags, by: st.me, owner: c.owner_name || st.me, move });
      actions.mutateWs(() => r.ws);
      onDone(`Applied: ${decisionLabel(rec.decision)} ${c.campaign_name}. See Manage → Decision log (Undo is there).`);
    } catch (e) { onDone((e as Error).message); }
  };
  const word = decisionLabel(rec.decision as Decision);
  return (
    <Drawer testid="apply-sheet" title={`${word}: ${c.campaign_name}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><span className="spacer" />
        <button className="btn primary" disabled={!!pv.error} onClick={apply} data-testid="apply-confirm">{rec.decision === 'SCALE' ? 'Apply this move' : `Apply "${word}"`}</button></>}>
      <div className="dsection"><h4>Why</h4><p>{rec.reasons.join(' ')}</p></div>
      {rec.decision === 'SCALE' && (
        <div className="dsection" data-testid="apply-move"><h4>Move planned budget</h4>
          {sources.length ? <div className="dfields">
            <span>From</span><select value={from} onChange={e => setFrom(e.target.value)} data-testid="apply-from">{sources.map(o => <option key={o.x.campaign_id} value={o.x.campaign_id}>{o.x.campaign_name} ({fmt(o.spare, 'inr')} left)</option>)}</select>
            <span>Amount (₹)</span><input type="number" min={0} step={1000} value={amount} onChange={e => setAmount(e.target.value)} data-testid="apply-amount" />
          </div> : <p className="hint">No campaign has planned budget left to move. Enter planned budgets in Manage → Campaigns first.</p>}
        </div>)}
      <div className="dsection" data-testid="apply-preview"><h4>What changes (plan only — the data is never changed)</h4>
        {pv.error ? <p className="field-error" data-testid="apply-error">{pv.error}</p> : <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{pv.lines.map(l => <li key={l}>{l}</li>)}</ul>}
      </div>
    </Drawer>
  );
}
