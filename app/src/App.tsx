import { useEffect, useState } from 'react';
import { Manage } from './pages/Manage';
import { Channels } from './pages/Channels';
import { Diagnose } from './pages/Diagnose';
import { Settings } from './pages/Settings';
import { Overview } from './pages/Overview';
import { useApp } from './state/useApp';
import { resetMessage } from './ui/messages';
import { Nav, TopBar } from './ui/Shell';
import { CopilotPanel } from './ui/Copilot';
import { ASK_EVENT } from './ui/ask';
import { PAGES, type Page } from './ui/nav';
import { CrashProbe, ErrorBoundary } from './ui/ErrorBoundary';

const pageFromHash = (): Page => {
  const p = location.hash.replace(/^#\/?/, '').split('/')[0] as Page;
  return PAGES.some(x => x.id === p) ? p : 'overview';
};

export default function App() {
  const { phase, fatal, state: st, actions } = useApp();
  const [page, setPage] = useState<Page>(pageFromHash);
  const [copilot, setCopilot] = useState(false);
  useEffect(() => { const f = () => setPage(pageFromHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { const f = () => setCopilot(true); addEventListener(ASK_EVENT, f); return () => removeEventListener(ASK_EVENT, f); }, []);
  const go = (p: Page) => { location.hash = `/${p}`; setPage(p); };

  if (phase === 'error') return <div className="loading"><div className="msg err">Could not start: {fatal}</div></div>;
  if (!st) return <div className="loading">Loading the dataset…</div>;
  return (
    <div className="app">
      <TopBar st={st} actions={actions} copilotOpen={copilot} onCopilot={() => setCopilot(o => !o)} />
      <div className="body">
        <Nav page={page} go={go} />
        <main>
          <ErrorBoundary label={page} resetKey={`${page}|${st.active.key}|${st.asOf}|${st.ws.edits.length}`}
            onReset={() => { if (confirm(resetMessage(st.shared, st.active.kind === 'upload'))) actions.resetToOriginal(); }}>
            <CrashProbe view={page} />
            {page === 'overview' && <Overview st={st} actions={actions} />}
            {page === 'channels' && <Channels st={st} actions={actions} />}
            {page === 'diagnose' && <Diagnose st={st} actions={actions} />}
            {page === 'manage' && <Manage st={st} actions={actions} />}
            {page === 'settings' && <Settings key={st.active.key} st={st} actions={actions} />}
          </ErrorBoundary>
        </main>
        <ErrorBoundary label="copilot" resetKey={st.active.key}>
          <CrashProbe view="copilot" />
          <CopilotPanel key={`${st.active.key}|${st.resets}`} open={copilot} onClose={() => setCopilot(false)} st={st} actions={actions} />
        </ErrorBoundary>
      </div>
    </div>
  );
}
