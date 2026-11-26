import { resetMessage } from './messages';
import { HowToTest } from './HowToTest';
import { useRef, useState } from 'react';
import { addDays } from '../engine/data';
import type { Issue } from '../engine/validate';
import type { Actions, AppState, PendingUpload } from '../state/useApp';
import { Mark } from './Num';
import { PAGES, peopleNames, type Page } from './nav';

export function TopBar({ st, actions, onCopilot, copilotOpen }: { st: AppState; actions: Actions; onCopilot: () => void; copilotOpen: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingUpload | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [howto, setHowto] = useState(false);
  const [menu, setMenu] = useState(false);
  const { active, asOf, range, save } = st;
  const step = (n: number) => { const d = addDays(asOf, n); if (d >= range.min && d <= range.max) actions.setAsOf(d); };
  const evStart = st.s.eventDays[0];

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null); setBusy('Reading and checking the workbook…');
    try { setPending(await actions.readUpload(f)); }
    catch (e) { setErr(`Could not read ${f.name}: ${(e as Error).message}`); }
    finally { setBusy(null); if (file.current) file.current.value = ''; }
  };

  return (
    <header className="topbar">
      <div className="brand"><b>Growth Center</b><span>{String(st.ds.event.event_name ?? 'Event')}</span></div>

      <div className="group" title="Every number is computed as of the end of this day (IST). Range comes from the dataset's history.">
        <span className="label">Data up to</span>
        <button className="btn small" onClick={() => step(-1)} disabled={asOf <= range.min} aria-label="previous day">◀</button>
        <input type="date" value={asOf} min={range.min} max={range.max} onChange={e => e.target.value && actions.setAsOf(e.target.value)} data-testid="asof"
          title={`Data covers ${range.min} to ${range.max}`} />
        <button className="btn small" onClick={() => step(1)} disabled={asOf >= range.max} aria-label="next day">▶</button>
        {evStart && evStart >= range.min && evStart <= range.max && <button className="btn small" onClick={() => actions.setAsOf(addDays(evStart, -1))} title="The day before the fest starts">Before the fest</button>}
        <button className="btn small" onClick={() => actions.setAsOf(range.max)} title="Last day covered by the data">Latest</button>
      </div>

      <div className="group">
        <span className={`pill ${active.kind === 'upload' ? 'upload' : ''}`} data-testid="dataset-badge"
          title={active.kind === 'upload' ? `${active.fileName} — stored in this browser (IndexedDB). Other browsers still see their own dataset.` : 'The dataset shipped with the app.'}>
          {active.kind === 'original' ? 'Original dataset' : `Uploaded: ${active.fileName}, ${new Date(active.uploadedAt!).toLocaleDateString('en-IN')}`}
          {st.ws.edits.length > 0 && <b>· {st.ws.edits.length} edit{st.ws.edits.length === 1 ? '' : 's'}</b>}
        </span>
        <input ref={file} type="file" accept=".xlsx" hidden onChange={e => onFile(e.target.files?.[0])} data-testid="upload-input" />
      </div>

      <span className="spacer" />
      <div className="group">
        <span className="label">You</span>
        <select value={st.me} onChange={e => actions.setMe(e.target.value)} title="Used for 'My tasks' and the edit log">
          {peopleNames(st).map(n => <option key={n}>{n}</option>)}
        </select>
      </div>
      <span className={`pill ${save.state}`} title={save.error ? `Shared save unavailable: ${save.error}. Your changes are kept in this browser.` : (save.state === 'local' ? 'No Supabase keys configured: saved in this browser only.' : '')} data-testid="save-status">
        {save.state === 'saving' ? 'Saving…' : save.state === 'saved' ? 'Saved' : save.state === 'local' ? (save.label || 'Offline (this browser only)') : save.state === 'error' ? save.label : '…'}
      </span>
      <button className="btn" onClick={() => setHowto(true)} data-testid="howto-open">How to test this</button>
      <div className="menu">
          <button className="btn" data-testid="data-menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}>Data ▾</button>
          {menu && <div className="menu-list" data-testid="data-menu-list" onClick={() => setMenu(false)}>
            <button className="btn" onClick={() => file.current?.click()} disabled={!!busy}>Upload .xlsx</button>
            <button className="btn" data-testid="download-xlsx" disabled={!!busy}
              title="The active dataset with all data edits applied, in the upload format: change it in Excel and upload it again."
              onClick={async () => { const { downloadDataset } = await import('../engine/exportXlsx'); downloadDataset(active.pack, st.ws.edits); }}>Download data (.xlsx)</button>
            <button className="btn" data-testid="reset-original" onClick={() => { if (confirm(resetMessage(st.shared, active.kind === 'upload'))) actions.resetToOriginal(); }}>Reset to original</button>
          </div>}
        </div>

      {howto && <HowToTest onClose={() => setHowto(false)} />}
      <button className="btn primary" onClick={onCopilot} aria-pressed={copilotOpen} data-testid="copilot-toggle">{copilotOpen ? 'Close Copilot' : 'Ask Copilot'}</button>

      {busy && <div className="overlay"><div className="dialog"><div className="content">{busy}</div></div></div>}
      {err && <div className="overlay" onClick={() => setErr(null)}><div className="dialog"><div className="content msg err">{err}</div></div></div>}
      {pending && <UploadDialog p={pending} onCancel={() => setPending(null)}
        onAccept={async () => { setBusy('Switching dataset…'); try { await actions.acceptUpload(pending); setPending(null); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); } }} />}
    </header>
  );
}

function IssueList({ items }: { items: Issue[] }) {
  return <>{items.map((i, k) => (
    <div className="issue" key={k}>
      <span className="where">{i.sheet}{i.column ? ` › ${i.column}` : ''}</span>: {i.message}
      {i.fix && <span className="sub fix"><b>How to fix:</b> {i.fix}</span>}
      {i.rows?.length ? <span className="sub">Rows {i.rows.join(', ')}{(i.count ?? 0) > i.rows.length ? ` … and ${(i.count ?? 0) - i.rows.length} more` : ''}</span> : null}
    </div>))}</>;
}

export function UploadDialog({ p, onCancel, onAccept }: { p: PendingUpload; onCancel: () => void; onAccept: () => void }) {
  const r = p.result;
  return (
    <div className="overlay" role="dialog" aria-modal="true" data-testid="upload-dialog">
      <div className="dialog">
        <header><h2>{r.ok ? 'Ready to switch dataset' : 'This file can’t be used'}</h2><span className="hint">{p.fileName}</span></header>
        <div className="content">
          {!r.ok && <>
            <div className="msg err">Nothing was changed. Fix these {r.errors.length} problem{r.errors.length === 1 ? '' : 's'} in the workbook and upload again — no numbers are computed from a file that fails these checks.</div>
            <h3>Errors</h3><IssueList items={r.errors} />
          </>}
          {r.ok && <>
            <div className="msg ok">The workbook passed validation. Every screen will recompute from it.</div>
            <table className="grid"><thead><tr><th>Sheet</th><th className="r">Rows</th></tr></thead>
              <tbody>{r.stats.map(x => <tr key={x.sheet}><td>{x.sheet}</td><td className="r">{x.rows.toLocaleString('en-IN')}<Mark kind="data" /></td></tr>)}</tbody></table>
          </>}
          {r.warnings.length > 0 && <><h3 style={{ marginTop: 12 }}>Warnings ({r.warnings.length})</h3><IssueList items={r.warnings} /></>}
        </div>
        <footer>
          <button className="btn" onClick={onCancel}>{r.ok ? 'Cancel' : 'Close'}</button>
          {r.ok && <button className="btn primary" onClick={onAccept} data-testid="upload-accept">Use this dataset</button>}
        </footer>
      </div>
    </div>
  );
}

export function Nav({ page, go }: { page: Page; go: (p: Page) => void }) {
  return (
    <nav className="nav">
      {PAGES.map(p => <button key={p.id} className={page === p.id ? 'active' : ''} onClick={() => go(p.id)}>{p.label}</button>)}
      <div className="legend" data-testid="legend">Numbers are computed from the data (hover one for its source). <Mark kind="assumption" /> = estimate based on an editable assumption.</div>
    </nav>
  );
}

