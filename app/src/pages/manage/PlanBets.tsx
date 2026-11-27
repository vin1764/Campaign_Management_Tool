// Manage → Bets: the five 2026 bets of the Part 1 plan. The bets, their calls, owners, budgets and scale / change /
// stop rules are PLAN inputs (src/config/plan-2026.json); each indicator's value is either LIVE (computed from the data
// at the as-of date) or MANUAL (entered weekly by the owner, stored with who and when). A red or amber flag offers
// "Create task" (owner = bet owner, KPI = that indicator, deadline = as-of + 7 days, category = the bet).
import { useMemo, useState } from 'react';
import { betViews, FLAG_WORD, ruleText, type FlagColour, type IndicatorView, type PlanBet } from '../../engine/plan';
import { withBaseline } from '../../engine/taskKpi';
import { uid } from '../../engine/uid';
import { addTask } from '../../engine/workspace';
import type { Actions, AppState } from '../../state/useApp';
import { fmt } from '../../ui/format';
import { Details, Drawer, Info, RowMenu } from '../../ui/layout';
import { askCopilot } from '../../ui/ask';
import { initials, plainChannel } from '../../ui/listFormat';
import { Num } from '../../ui/Num';
import { PlanBadge } from '../PlanCards';
import { flagTaskDraft, showValue } from '../../ui/betFormat';
import { AskButton } from '../../ui/AskButton';

const DOT: Record<FlagColour, string> = { red: 'high', amber: 'medium', green: 'ok', none: 'info', 'no-rule': 'info', 'no-value': 'info' };
const RANK: Record<FlagColour, number> = { red: 0, amber: 1, green: 2, none: 3, 'no-value': 4, 'no-rule': 5 };
const worst = (xs: IndicatorView[]) => xs.reduce<FlagColour>((a, i) => (RANK[i.flag] < RANK[a] ? i.flag : a), 'no-rule');

export function PlanBets({ st, actions }: { st: AppState; actions: Actions }) {
  const { plan } = st;
  const views = useMemo(() => betViews(plan, st.ds, st.s, st.ref, st.ws.betEntries ?? []), [plan, st.ds, st.s, st.ref, st.ws.betEntries]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const open = views.find(v => v.bet.id === openId) ?? null;
  const F = plan.funding, H = plan.holdout;
  const createTask = (bet: PlanBet, i: IndicatorView) => {
    const d = flagTaskDraft(st, bet, i);
    actions.mutateWs(w => addTask(w, withBaseline(d, st.ds, st.s, st.pc), { by: 'user' }));
    setMsg(`Task created: “${d.title}” (owner ${d.owner}, due ${d.due}). See Manage → Tasks.`);
  };
  const enter = (i: IndicatorView, value: number) => actions.mutateWs(w => ({
    ...w, betEntries: [...(w.betEntries ?? []), { id: uid('E'), indicator_id: i.ind.id, value, by: st.me, at: new Date().toISOString(), week: st.s.asOf }],
    activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: `${i.ind.label}: ${i.unit === 'share' ? `${Math.round(value * 1000) / 10}%` : value} entered by ${st.me}` }],
  }));
  return (
    <div className="panel card span6" data-testid="plan-bets">
      <header className="card-header"><div className="ch-text"><h3><span data-testid="bets-funding" title={`Funded ${fmt(F.funded_inr, 'inr')} · ${fmt(F.owner_weeks_funded, 'dec1')} of ~${fmt(F.owner_weeks_available)} owner-weeks · ${fmt(F.owner_weeks_reserve, 'dec1')} in reserve (plan values)`}>2026 bets: {fmt(F.funded_inr, 'inr')} funded</span> <PlanBadge /><Info text={`The five bets of the Part 1 plan. Calls, owners, budgets and the scale / change / stop rules are team inputs (src/config/plan-2026.json). Live indicators are computed from the data at ${st.s.asOf}; manual ones are entered weekly by the owner. Green = scale, amber = change, red = stop.`} /></h3></div>
        <div className="ch-actions"><AskButton about={{ section: 'manage-bets', entities: [], asOf: st.asOf }} /></div></header>
      {msg && <div className="msg ok" data-testid="bet-task-created" onClick={() => setMsg(null)}>{msg}</div>}
      <div className="lrows">
        {views.map(({ bet, indicators }) => {
          const w = worst(indicators);
          return (
            <div key={bet.id} className="lrow" role="button" tabIndex={0} onClick={() => setOpenId(bet.id)} onKeyDown={e => { if (e.key === 'Enter') setOpenId(bet.id); }} data-testid="plan-bet" data-flag={w}>
              {w !== 'no-rule' && <span className={`dot ${DOT[w]}`} title={FLAG_WORD[w]} />}
              <div className="lmain"><div className="lt"><span>{bet.name}</span></div>
                <div className="ls" title={indicators.map(i => `${i.ind.label} (${i.ind.source === 'live' ? 'live' : 'entered by owner'})`).join(' · ')}>{(() => { const l = indicators.filter(i => i.ind.source === 'live').length, m = indicators.length - l;
                  return `${bet.budget_inr != null ? `${fmt(bet.budget_inr, 'inr')} · ` : ''}${l} live indicator${l === 1 ? '' : 's'}${m ? `, ${m} entered by owner` : ''}`; })()}</div></div>
              <div className="lr">
                {bet.call && <span className="hint" style={{ minWidth: 92, textAlign: 'right' }}>{bet.call}</span>}
                {w !== 'no-rule' && <span className="hint" style={{ minWidth: 84, textAlign: 'right' }}>{FLAG_WORD[w]}</span>}
                {bet.owner && <span className="avatar" title={bet.owner}>{initials(bet.owner)}</span>}
                <span onClick={e => e.stopPropagation()}><RowMenu testid="plan-bet-menu" items={[{ label: 'Open', onClick: () => setOpenId(bet.id) },
                  { label: 'Ask Copilot', onClick: () => askCopilot({ about: { section: 'manage-bets', entities: [{ kind: 'bet', id: bet.id, label: bet.name }], asOf: st.asOf } }), testid: 'plan-bet-ask' }]} /></span>
              </div>
            </div>);
        })}
      </div>
      <Details id="bets-not-doing" summary={`Not doing (${plan.not_doing.length})`}>
        <ul className="not-doing" data-testid="not-doing">{plan.not_doing.map(n => <li key={n.name}><b>{n.name}</b> — {n.reason ?? <span className="hint" title="Reason pending: Part 1 hand-off">reason pending</span>}</li>)}</ul>
      </Details>
      {open && (
        <Drawer testid="plan-bet-drawer" title={open.bet.name} onClose={() => setOpenId(null)}>
          <div className="dfields">
            <span>Call</span><span>{open.bet.call ?? <span className="hint">pending</span>} <PlanBadge /></span>
            <span>Owner</span><span>{open.bet.owner ?? <span className="hint">pending</span>}</span>
            <span>Fix IDs</span><span>{open.bet.fix_ids.length ? open.bet.fix_ids.join(', ') : <span className="hint">pending</span>}</span>
            <span>Budget</span><span>{open.bet.budget_inr == null ? <span className="hint">pending</span> : <Num v={open.bet.budget_inr} f="inr" kind="assumption" />} · {open.bet.owner_weeks == null ? <span className="hint">owner-weeks pending</span> : <><Num v={open.bet.owner_weeks} f="dec1" kind="assumption" /> owner-weeks</>}</span>
            <span>Timing</span><span>{open.bet.timing ?? <span className="hint">pending</span>}</span>
            <span>Expected extra visitors</span><span>{open.bet.expected_extra_visitors.base == null ? <span className="hint">pending</span> : <><Num v={open.bet.expected_extra_visitors.base} kind="assumption" />–<Num v={open.bet.expected_extra_visitors.stretch} kind="assumption" /> (base–stretch)</>}</span>
            <span>Main risk</span><span>{open.bet.main_risk ?? <span className="hint">pending</span>}</span>
            <span>Holdout</span><span data-testid="bet-holdout">{open.bet.holdout ?? (H.share != null ? <span className="hint">Plan default: {Math.round(H.share * 100)}% held out ≈ {fmt(H.people)} people, ~{H.detectable_points}-point change detectable (applies where the hand-off specifies a holdout).</span> : <span className="hint">—</span>)}</span>
          </div>
          <div className="dsection"><h4>Indicators</h4>
            {open.indicators.map(i => <IndicatorRow key={i.ind.id} i={i} onTask={() => createTask(open.bet, i)} onEnter={v => enter(i, v)} />)}
          </div>
        </Drawer>)}
    </div>
  );
}

function IndicatorRow({ i, onTask, onEnter }: { i: IndicatorView; onTask: () => void; onEnter: (v: number) => void }) {
  const [val, setVal] = useState('');
  const share = i.unit === 'share';
  const rules = (['scale', 'change', 'stop'] as const).filter(k => i.ind.rules[k]).map(k => ruleText(k, i.ind.rules[k]!, i.unit));
  const submit = () => { const n = Number(val); if (val.trim() === '' || !Number.isFinite(n)) return; onEnter(share ? n / 100 : n); setVal(''); };
  return (
    <div className="ind" data-testid="indicator" data-flag={i.flag}>
      <div className="ind-head">
        <span className={`dot ${DOT[i.flag]}`} />
        <b>{i.ind.label}</b>
        <span className="hint">{i.ind.source === 'live' ? 'live from the data' : 'entered by owner'}</span>
        <span className="ind-v n" data-testid="indicator-value">{showValue(i)}</span>
      </div>
      <div className="ind-body">
        <span data-testid="indicator-flag"><b>{FLAG_WORD[i.flag]}</b>{i.rule && i.ruleKind ? ` — ${ruleText(i.ruleKind, i.rule, i.unit)}` : ''}{i.rule?.action ? `. ${i.rule.action}` : ''}</span>
        {!rules.length && <span className="hint"> Rules (scale / change / stop) pending: Part 1 hand-off section 5.</span>}
        {rules.length > 0 && <span className="hint"> Rules: {rules.join(' · ')}.</span>}
        {i.entered && <span className="hint" data-testid="indicator-entered"> Entered by {i.entered.by}, {i.entered.at.slice(0, 10)}.</span>}
        {i.note && <span className="hint"> {i.note}</span>}
        {i.breakdown && i.breakdown.length > 0 && <div className="hint" data-testid="indicator-breakdown">₹ per expected visitor: {i.breakdown.map(b => `${plainChannel(b.label)} ${b.value == null ? 'n/a' : fmt(b.value, 'inr')}`).join(' · ')}</div>}
      </div>
      <div className="ind-actions">
        {i.ind.source === 'manual' && <><input type="number" step="any" placeholder={share ? 'this week, %' : 'this week'} value={val} onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submit(); }} data-testid="indicator-input" />
          <button className="btn" onClick={submit} data-testid="indicator-save">Save value</button></>}
        {(i.flag === 'red' || i.flag === 'amber') && <button className="btn primary" onClick={onTask} data-testid="indicator-task">Create task</button>}
      </div>
    </div>
  );
}
