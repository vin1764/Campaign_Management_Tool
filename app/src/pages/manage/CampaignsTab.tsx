// Manage → Campaigns: one line per campaign (name · owner and channel muted; spend vs plan and the plan status on the
// right; "⋯"), a drawer for every editable field. Owner and planned dates are DATA (logged edits); planned budget,
// status and notes are the team's plan (workspace). Presentation only.
import { useState } from 'react';
import { istDate } from '../../engine/data';
import { campaignEdit } from '../../engine/edits';
import type { CampaignMeta } from '../../engine/workspace';
import type { Actions, AppState } from '../../state/useApp';
import { CAMPAIGN_STATUSES } from '../../state/taskFilters';
import { fmt } from '../../ui/format';
import { Drawer, Info, RowMenu } from '../../ui/layout';
import { plainChannel } from '../../ui/listFormat';
import { Num } from '../../ui/Num';
import { askCopilot } from '../../ui/ask';
import { AskButton } from '../../ui/AskButton';

const blankMeta: CampaignMeta = { status: 'active', planned_budget_inr: null, notes: '' };

/** keep the original time-of-day / offset when only the date is changed */
const withDate = (old: unknown, date: string) => {
  const s = String(old ?? '');
  const m = /^\d{4}-\d{2}-\d{2}(T.*)$/.exec(s);
  return `${date}${m ? m[1] : 'T09:00:00+05:30'}`;
};

export function CampaignsTab({ st, actions }: { st: AppState; actions: Actions }) {
  const { s, ds, ws } = st;
  const [msg, setMsg] = useState<{ kind: 'err' | 'ok'; text: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const owners = new Map<string, string | null>();
  for (const c of ds.tables.campaigns) if (c.owner_name) owners.set(String(c.owner_name), c.owner_id ?? null);
  const who = { by: 'user' as const, actor: st.me };

  const dataEdit = (id: string, changes: Parameters<typeof campaignEdit>[2]) => {
    try { const e = campaignEdit(ds, id, changes, who); actions.applyEdit(e); setMsg({ kind: 'ok', text: `Logged: ${e.summary}` }); }
    catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); }
  };
  const setMeta = (id: string, name: string, patch: Partial<CampaignMeta>, text: string) => actions.mutateWs(w => ({
    ...w, campaignMeta: { ...w.campaignMeta, [id]: { ...blankMeta, ...w.campaignMeta[id], ...patch } },
    activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: `${name}: ${text}` }],
  }));
  const c = s.campaigns.find(x => x.campaign_id === openId) ?? null;
  const m = c ? { ...blankMeta, ...ws.campaignMeta[c.campaign_id] } : blankMeta;

  return (
    <div className="panel card" data-testid="campaigns-table">
      <header className="card-header"><div className="ch-text"><h3>Campaigns<Info text="Owner and planned dates are data fields: changing them goes into the edit log. Planned budget, status and notes are your team's plan (saved in the workspace)." /></h3></div>
        <div className="ch-actions"><AskButton about={{ section: 'manage-campaigns', entities: [], asOf: st.asOf }} /></div></header>
      {msg && <div className={`msg ${msg.kind}`} onClick={() => setMsg(null)}>{msg.text}</div>}
      <div className="lrows">
        {s.campaigns.map(x => {
          const mm = { ...blankMeta, ...ws.campaignMeta[x.campaign_id] };
          return (
            <div key={x.campaign_id} className="lrow" role="button" tabIndex={0} onClick={() => setOpenId(x.campaign_id)} onKeyDown={e => { if (e.key === 'Enter') setOpenId(x.campaign_id); }} data-testid="campaign-row">
              <div className="lmain"><div className="lt"><span>{x.campaign_name}</span></div><div className="ls">{x.owner_name ?? 'No owner'}</div></div>
              <div className="lr" onClick={e => e.stopPropagation()}>
                <span title={mm.planned_budget_inr ? `Net spend ${fmt(x.spend, 'inr')} of the planned ${fmt(mm.planned_budget_inr, 'inr')}` : 'Net spend to date (no planned budget entered)'}>
                  <Num v={x.spend} f="inr" /> <span className="hint">spent{mm.planned_budget_inr ? ` of ${fmt(mm.planned_budget_inr, 'inr')}` : ''}</span></span>
                <span className="hint" style={{ minWidth: 56, textAlign: 'right' }} title="Plan status (team)">{mm.status}</span>
                <RowMenu testid="campaign-menu" items={[{ label: 'Edit', onClick: () => setOpenId(x.campaign_id), testid: 'campaign-edit' },
                  { label: 'Ask Copilot', onClick: () => askCopilot({ about: { section: 'manage-campaigns', entities: [{ kind: 'campaign', id: x.campaign_id, label: x.campaign_name }], asOf: st.asOf } }), testid: 'campaign-ask' }]} />
              </div>
            </div>);
        })}
      </div>
      {c && (
        <Drawer testid="campaign-drawer" title={c.campaign_name} onClose={() => setOpenId(null)}>
          <p className="hint" style={{ margin: 0 }}>{plainChannel(c.channel)}</p>
          <div className="dsection"><h4>Data (changes are logged and can be undone)</h4>
            <div className="dfields">
              <span>Owner</span><input list="owner-list" defaultValue={c.owner_name ?? ''} key={`o-${c.owner_name}`} data-testid="c-owner"
                onBlur={e => { const v = e.target.value.trim(); if (v && v !== c.owner_name) dataEdit(c.campaign_id, { owner_name: v, owner_id: owners.get(v) ?? null }); }} />
              <span>Planned start</span><input type="date" value={istDate(c.planned_start_at) || ''} onChange={e => e.target.value && dataEdit(c.campaign_id, { planned_start_at: withDate(c.planned_start_at, e.target.value) })} />
              <span>Planned end</span><input type="date" value={istDate(c.planned_end_at) || ''} onChange={e => e.target.value && dataEdit(c.campaign_id, { planned_end_at: withDate(c.planned_end_at, e.target.value) })} />
              <span>Net spend to {st.asOf}</span><span><Num v={c.spend} f="inr" /></span>
            </div>
          </div>
          <div className="dsection"><h4>Plan (your team)</h4>
            <div className="dfields">
              <span>Planned budget (₹)</span><input type="number" min={0} step={1000} defaultValue={m.planned_budget_inr ?? ''} key={`b-${m.planned_budget_inr}`} placeholder="—" data-testid="c-budget"
                onBlur={e => { const raw = e.target.value.trim(); const v = raw === '' ? null : Math.max(0, Math.round(Number(raw))); if (v !== m.planned_budget_inr && (v === null || Number.isFinite(v))) setMeta(c.campaign_id, c.campaign_name, { planned_budget_inr: v }, `planned budget → ${v ?? 'none'}`); }} />
              <span>Spend vs plan</span><span>{m.planned_budget_inr ? <Num v={c.spend / m.planned_budget_inr} f="pct" kind="assumption" note="actual spend ÷ the planned budget you entered" /> : <span className="hint">no plan entered</span>}</span>
              <span>Status</span><select value={m.status} onChange={e => setMeta(c.campaign_id, c.campaign_name, { status: e.target.value as CampaignMeta['status'] }, `status → ${e.target.value}`)} data-testid="c-status">
                {CAMPAIGN_STATUSES.map(x => <option key={x}>{x}</option>)}</select>
              <span>Notes</span><input defaultValue={m.notes} key={`n-${m.notes}`} placeholder="Add a note" onBlur={e => { if (e.target.value !== m.notes) setMeta(c.campaign_id, c.campaign_name, { notes: e.target.value }, 'notes updated'); }} />
            </div>
          </div>
          <datalist id="owner-list">{[...owners.keys()].map(o => <option key={o} value={o} />)}</datalist>
        </Drawer>)}
    </div>
  );
}
