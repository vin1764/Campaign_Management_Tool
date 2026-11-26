import { useEffect, useState } from 'react';
import { Manage } from './pages/Manage';
import { Overview, Placeholder } from './pages/Overview';
import { useApp } from './state/useApp';
import { CopilotPanel, Nav, TopBar } from './ui/Shell';
import { PAGES, type Page } from './ui/nav';

const pageFromHash = (): Page => {
  const p = location.hash.replace(/^#\/?/, '').split('/')[0] as Page;
  return PAGES.some(x => x.id === p) ? p : 'overview';
};

export default function App() {
  const { phase, fatal, state: st, actions } = useApp();
  const [page, setPage] = useState<Page>(pageFromHash);
  const [copilot, setCopilot] = useState(false);
  useEffect(() => { const f = () => setPage(pageFromHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const go = (p: Page) => { location.hash = `/${p}`; setPage(p); };

  if (phase === 'error') return <div className="loading"><div className="msg err">Could not start: {fatal}</div></div>;
  if (!st) return <div className="loading">Loading the dataset…</div>;
  return (
    <div className="app">
      <TopBar st={st} actions={actions} copilotOpen={copilot} onCopilot={() => setCopilot(o => !o)} />
      <div className="body">
        <Nav page={page} go={go} />
        <main>
          {page === 'overview' && <Overview st={st} />}
          {page === 'channels' && <Placeholder title="Channels" what="Next step: per-campaign metrics with SCALE / KEEP / FIX / STOP and reasons, plus the budget-shift simulator." />}
          {page === 'diagnose' && <Placeholder title="Diagnose" what="Next step: funnel leaks with people lists, and which pre-event signals predict show-up." />}
          {page === 'manage' && <Manage st={st} actions={actions} />}
        </main>
        <CopilotPanel open={copilot} onClose={() => setCopilot(false)} />
      </div>
    </div>
  );
}
