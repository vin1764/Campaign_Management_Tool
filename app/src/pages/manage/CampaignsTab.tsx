import { useState } from 'react';
import { istDate } from '../../engine/data';
import { campaignEdit } from '../../engine/edits';
import type { CampaignMeta } from '../../engine/workspace';
import type { Actions, AppState } from '../../state/useApp';
import { Num } from '../../ui/Num';
import { CAMPAIGN_STATUSES } from '../../state/taskFilters';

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

  return (
    <div className="panel">
      <header>
        <h3>Campaigns</h3>
        <span className="hint">Owner and planned dates are data fields — changing them goes into the edit log. Planned budget, status and notes are your team’s plan (workspace).</span>
      </header>
      {msg && <div className={`msg ${msg.kind}`} onClick={() => setMsg(null)}>{msg.text}</div>}
      <datalist id="owner-list">{[...owners.keys()].map(o => <option key={o} value={o} />)}</datalist>
      <table className="grid" data-testid="campaigns-table">
        <thead><tr>
          <th>Campaign</th><th>Owner</th><th>Planned start</th><th>Planned end</th>
          <th className="r">Planned budget</th><th className="r">Net spend to {st.asOf}</th><th className="r">Spend vs plan</th><th>Status</th><th>Notes</th>
        </tr></thead>
        <tbody>
          {s.campaigns.map(c => {
            const m = { ...blankMeta, ...ws.campaignMeta[c.campaign_id] };
            return (
              <tr key={c.campaign_id}>
                <td><b>{c.campaign_name}</b><span className="sub">{c.campaign_id} · {c.channel}</span></td>
                <td style={{ minWidth: 150 }}>
                  <input className="cell" list="owner-list" defaultValue={c.owner_name ?? ''} key={`o-${c.owner_name}`}
                    onBlur={e => { const v = e.target.value.trim(); if (v && v !== c.owner_name) dataEdit(c.campaign_id, { owner_name: v, owner_id: owners.get(v) ?? null }); }} />
                </td>
                <td><input className="cell" type="date" value={istDate(c.planned_start_at) || ''} onChange={e => e.target.value && dataEdit(c.campaign_id, { planned_start_at: withDate(c.planned_start_at, e.target.value) })} /></td>
                <td><input className="cell" type="date" value={istDate(c.planned_end_at) || ''} onChange={e => e.target.value && dataEdit(c.campaign_id, { planned_end_at: withDate(c.planned_end_at, e.target.value) })} /></td>
                <td className="r" style={{ minWidth: 120 }}>
                  <input className="cell num" type="number" min={0} step={1000} defaultValue={m.planned_budget_inr ?? ''} key={`b-${m.planned_budget_inr}`} placeholder="—"
                    title="assumption / plan: entered by the team"
                    onBlur={e => { const raw = e.target.value.trim(); const v = raw === '' ? null : Math.max(0, Math.round(Number(raw))); if (v !== m.planned_budget_inr && (v === null || Number.isFinite(v))) setMeta(c.campaign_id, c.campaign_name, { planned_budget_inr: v }, `planned budget → ${v ?? 'none'}`); }} />
                </td>
                <td className="r"><Num v={c.spend} f="inr" /></td>
                <td className="r">{m.planned_budget_inr ? <Num v={c.spend / m.planned_budget_inr} f="pct" kind="assumption" note="actual spend ÷ the planned budget you entered" /> : <span className="hint">—</span>}</td>
                <td>
                  <select className="cell" value={m.status} onChange={e => setMeta(c.campaign_id, c.campaign_name, { status: e.target.value as CampaignMeta['status'] }, `status → ${e.target.value}`)}>
                    {CAMPAIGN_STATUSES.map(x => <option key={x}>{x}</option>)}
                  </select>
                </td>
                <td style={{ minWidth: 180 }}>
                  <input className="cell" defaultValue={m.notes} key={`n-${m.notes}`} placeholder="Add a note"
                    onBlur={e => { if (e.target.value !== m.notes) setMeta(c.campaign_id, c.campaign_name, { notes: e.target.value }, 'notes updated'); }} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
