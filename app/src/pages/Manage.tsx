import { useEffect, useState } from 'react';
import type { Actions, AppState } from '../state/useApp';
import { BetsTab } from './manage/BetsTab';
import { CampaignsTab } from './manage/CampaignsTab';
import { EditsTab } from './manage/EditsTab';
import { TasksTab } from './manage/TasksTab';
import { DecisionsTab } from './manage/DecisionsTab';
import { peopleNames } from '../ui/nav';

type Tab = 'campaigns' | 'tasks' | 'bets' | 'decisions' | 'edits';
const TABS: Tab[] = ['campaigns', 'tasks', 'bets', 'decisions', 'edits'];
const tabFromHash = (): Tab => { const t = location.hash.split('/')[2] as Tab; return TABS.includes(t) ? t : 'tasks'; };

export function Manage({ st, actions }: { st: AppState; actions: Actions }) {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  // follow the URL: links, back/forward and typed URLs like #/manage/edits switch the tab even when already on Manage
  useEffect(() => { const f = () => setTab(tabFromHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const go = (t: Tab) => { location.hash = `/manage/${t}`; setTab(t); };
  return (
    <>
      <div className="page-head"><h2>Manage</h2><span className="spacer" />
        <label className="me-picker" title="Used for 'Mine', task ownership and the edit log">You
          <select value={st.me} onChange={e => actions.setMe(e.target.value)} data-testid="me-picker">
            {peopleNames(st).map(n => <option key={n}>{n}</option>)}
          </select></label></div>
      <div className="tabs" role="tablist">
        {([['tasks', 'Tasks'], ['campaigns', 'Campaigns'], ['bets', 'Bets'], ['decisions', 'Decision log'], ['edits', 'Data edits']] as [Tab, string][])
          .map(([id, label]) => <button key={id} role="tab" className={tab === id ? 'active' : ''} onClick={() => go(id)} data-testid={`tab-${id}`}>{label}</button>)}
      </div>
      <div className="manage-body">
      {tab === 'campaigns' && <CampaignsTab st={st} actions={actions} />}
      {tab === 'tasks' && <TasksTab st={st} actions={actions} />}
      {tab === 'bets' && <BetsTab st={st} actions={actions} />}
      {tab === 'decisions' && <DecisionsTab st={st} actions={actions} />}
      {tab === 'edits' && <EditsTab st={st} actions={actions} />}
      </div>
    </>
  );
}
