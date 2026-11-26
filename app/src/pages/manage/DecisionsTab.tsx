// Manage → Decision log: every decision applied to the plan, one line each (what, when, result so far), a drawer with
// the snapshot, the expected effect and the tasks it created, and Undo (restores the plan exactly).
import { useState } from 'react';
import { resultSoFar, undoDecision, decisionWord, type DecisionRecord } from '../../engine/decisions';
import type { Actions, AppState } from '../../state/useApp';
import { AskButton } from '../../ui/AskButton';
import { fmt } from '../../ui/format';
import { Drawer, Info, RowMenu } from '../../ui/layout';
import { when } from '../../ui/listFormat';

const money = (v: number | null) => (v == null ? 'n/a' : fmt(v, 'inr'));

export function DecisionsTab({ st, actions }: { st: AppState; actions: Actions }) {
  const list = [...(st.ws.decisions ?? [])].reverse();
  const [openId, setOpenId] = useState<string | null>(null);
  const undo = (r: DecisionRecord) => { if (confirm(`Undo "${decisionWord(r.decision)} ${r.campaign_name}"? The plan goes back to how it was; its tasks are removed if nobody changed them.`)) actions.mutateWs(w => undoDecision(w, r.id)); };
  const open = list.find(r => r.id === openId) ?? null;
  return (
    <div className="panel card" data-testid="decision-log">
      <header className="card-header"><div className="ch-text"><h3>Decision log<Info text="Decisions applied from Channels change the plan only (status, planned budget, tasks) — never the data. Each entry keeps the numbers at that moment; 'Result so far' compares them with the data now. Undo restores the plan exactly." /></h3></div>
        <div className="ch-actions"><AskButton about={{ section: 'manage-campaigns', entities: [], asOf: st.asOf }} /></div></header>
      <div className="lrows">
        {list.map(r => {
          const res = resultSoFar(st.s, r);
          return (
            <div key={r.id} className={`lrow ${r.undone_at ? 'undone' : ''}`} role="button" tabIndex={0} onClick={() => setOpenId(r.id)} onKeyDown={e => { if (e.key === 'Enter') setOpenId(r.id); }} data-testid="decision-row">
              <div className="lmain"><div className="lt"><span className={`decision ${r.decision}`}>{decisionWord(r.decision)}</span><span>{r.campaign_name}</span></div>
                <div className="ls">{r.undone_at ? `Undone ${when(r.undone_at)}` : `Applied ${when(r.at)} · ${r.by}`}</div></div>
              <div className="lr" onClick={e => e.stopPropagation()}>
                <span title={`${r.snapshot.metric}: when applied → now`} data-testid="decision-result">{res ? `${money(res.then)} → ${money(res.value)}` : <span className="hint">campaign not in this data</span>}</span>
                <RowMenu testid="decision-menu" items={r.undone_at ? [] : [{ label: 'Undo', onClick: () => undo(r), testid: 'decision-undo' }]} />
              </div>
            </div>);
        })}
        {!list.length && <p className="empty">No decisions applied yet. On Channels, click a decision (Invest more / Keep / Fix / Stop) to apply it to the plan.</p>}
      </div>
      {open && (
        <Drawer testid="decision-drawer" title={`${decisionWord(open.decision)}: ${open.campaign_name}`} onClose={() => setOpenId(null)}
          footer={<><span className="spacer" />{!open.undone_at && <button className="btn danger" onClick={() => undo(open)} data-testid="decision-undo-drawer">Undo</button>}</>}>
          <div className="dsection"><h4>Expected effect</h4><p>{open.expected}</p></div>
          <DecisionNumbers r={open} st={st} />
          <div className="dsection"><h4>Tasks it created</h4><ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {open.task_ids.map(id => { const t = st.ws.tasks.find(x => x.id === id); return <li key={id}>{t ? `${t.title} — ${t.status}` : 'removed'}</li>; })}</ul></div>
        </Drawer>)}
    </div>
  );
}

function DecisionNumbers({ r, st }: { r: DecisionRecord; st: AppState }) {
  const res = resultSoFar(st.s, r);
  return (
    <div className="dsection" data-testid="decision-numbers"><h4>Result so far</h4>
      <div className="dfields">
        <span>{r.snapshot.metric}</span><span>{money(r.snapshot.value)} → <b>{money(res?.value ?? null)}</b></span>
        <span>Turn-up rate</span><span>{fmt(r.snapshot.show_rate, 'pct')} → <b>{fmt(res?.show_rate ?? null, 'pct')}</b></span>
        <span>Visitors</span><span>{fmt(r.snapshot.visitors)} → <b>{fmt(res?.visitors ?? null)}</b></span>
        <span>Data up to</span><span>{r.as_of} → <b>{st.asOf}</b></span>
      </div>
    </div>
  );
}
