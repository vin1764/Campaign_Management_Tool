// Copilot side panel (every screen). The model runs on the server; tools run here on the current data + date.
// Presentation: a chat thread (your question right, the answer left), a quiet "Numbers checked" badge, and one
// collapsed "Sources" toggle per answer (tools in plain words + the model). Logic (tools, grounding, cache) unchanged.
import { withBaseline } from '../engine/taskKpi';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { httpTransport, runTurn, type Turn } from '../copilot/loop';
import { acceptProposal, declineProposal, EMPTY_CONVERSATION, loadConversation, proposalToDraft, removeTurn, saveConversation, withTurn, type CopilotState } from '../copilot/session';
import { starterQuestions } from '../copilot/starters';
import { browserKV, cacheClear, cacheGet, cacheKey, cachePut, fromCache, rateCheck, rateMessage, rateRecord } from '../copilot/guard';
import { uid } from '../engine/uid';
import type { ToolContext } from '../copilot/tools';
import type { TaskDraft } from '../engine/workspace';
import type { Actions, AppState } from '../state/useApp';
import { ASK_EVENT, type AskDetail } from './ask';
import { aboutLabel, aboutLine, suggestionsFor, type About } from '../copilot/sections';

type Status = { kind: 'checking' } | { kind: 'ready'; model: string } | { kind: 'not-configured'; reason: string };

/** Tools in plain words (Sources). */
const TOOL_LABEL: Record<string, string> = {
  get_overview: 'Overview figures', get_campaigns: 'Campaign table', diagnose: 'Diagnosis (biggest win and flags)', get_leaks: 'Where we lose people',
  get_signal_lifts: 'Signals that predict who comes', simulate_reallocation: 'Budget simulator', query: 'Data query', calculate: 'Calculator',
  get_schema: 'What the data contains', list_tasks: 'Tasks', list_bets: 'Bets', propose_task: 'Task proposal', propose_decision: 'Decision preview', list_decisions: 'Decision log', get_plan: '2026 plan and pace', get_bets: 'Bets and their flags',
};

// ---- minimal, safe markdown: paragraphs, headings, bullet / numbered lists, short tables, **bold**, *italic*, `code`
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g).map((x, i) => {
    if (x.startsWith('**') && x.endsWith('**') && x.length > 4) return <b key={i}>{x.slice(2, -2)}</b>;
    if (x.startsWith('`') && x.endsWith('`') && x.length > 2) return <code key={i}>{x.slice(1, -1)}</code>;
    if (x.startsWith('*') && x.endsWith('*') && x.length > 2) return <i key={i}>{x.slice(1, -1)}</i>;
    return <Fragment key={i}>{x}</Fragment>;
  });
}
const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
export function Markdown({ text }: { text: string }) {
  const lines = text.split('\n');
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (t.startsWith('|') && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1].trim())) { // table
      const head = cells(t); const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]));
      i--;
      out.push(<table key={i} className="md-table"><thead><tr>{head.map((h, k) => <th key={k}>{inline(h)}</th>)}</tr></thead><tbody>{rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table>);
      continue;
    }
    if (/^([-*•]|\d+[.)])\s+/.test(t)) { // list (bullets or numbers), consecutive lines
      const ordered = /^\d+[.)]/.test(t); const items: string[] = [];
      const same = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/;
      while (i < lines.length && same.test(lines[i])) items.push(lines[i++].trim().replace(/^([-*•]|\d+[.)])\s+/, ''));
      i--;
      const L = ordered ? 'ol' : 'ul';
      out.push(<L key={i}>{items.map((x, k) => <li key={k}>{inline(x)}</li>)}</L>);
      continue;
    }
    if (/^#{1,4}\s/.test(t)) { out.push(<p key={i} className="md-h">{inline(t.replace(/^#+\s*/, ''))}</p>); continue; }
    out.push(<p key={i}>{inline(t)}</p>);
  }
  return <div className="answer">{out}</div>;
}

function ProposalCard({ turnId, p, st, actions, conversation, setConversation }: { turnId: string; p: Turn['proposals'][number]; st: AppState; actions: Actions; conversation: CopilotState; setConversation: (c: CopilotState) => void }) {
  const [d, setD] = useState<TaskDraft>(() => proposalToDraft(p.proposal));
  const [edit, setEdit] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (p.state !== 'pending') return <div className={`msg ${p.state === 'accepted' ? 'ok' : 'info'}`} data-testid="proposal-done">{p.state === 'accepted' ? `Task created (by copilot, confirmed by you): “${d.title}” — see Manage → Tasks.` : `Dismissed: “${d.title}”. Nothing was created.`}</div>;
  const set = (x: Partial<TaskDraft>) => setD({ ...d, ...x });
  const campaign = st.s.campaigns.find(c => c.campaign_id === d.campaign_id)?.campaign_name;
  const confirm = () => {
    if (!d.title.trim() || !d.owner.trim()) { setErr('Title and owner are required.'); return; }
    try { const r = acceptProposal(st.ws, conversation, turnId, p.id, withBaseline({ ...d, title: d.title.trim() }, st.ds, st.s), st.me); actions.mutateWs(() => r.ws); setConversation(r.conversation); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="proposal" data-testid="proposal-card">
      <div className="ptag">Proposed task — nothing is created until you confirm</div>
      {!edit ? <>
        <div className="ptitle" data-testid="proposal-title">{d.title}</div>
        <dl className="pfields">
          <div><dt>Owner</dt><dd data-testid="proposal-owner-value">{d.owner || '—'}</dd></div>
          <div><dt>Deadline</dt><dd>{d.due ?? '—'}</dd></div>
          <div><dt>KPI</dt><dd>{d.kpi || '—'}{d.kpi_target != null ? ` → ${d.kpi_target}` : ''}</dd></div>
          {campaign && <div><dt>Campaign</dt><dd>{campaign}</dd></div>}
        </dl>
      </> : <div className="pedit">
        <label>Title<input value={d.title} onChange={e => set({ title: e.target.value })} data-testid="proposal-title-input" /></label>
        <div className="row2">
          <label>Owner<input value={d.owner} onChange={e => set({ owner: e.target.value })} data-testid="proposal-owner" /></label>
          <label>Deadline<input type="date" value={d.due ?? ''} onChange={e => set({ due: e.target.value || null })} /></label>
        </div>
        <label>Campaign<select value={d.campaign_id ?? ''} onChange={e => set({ campaign_id: e.target.value || null })}><option value="">— none —</option>{st.s.campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
        <div className="row2">
          <label>KPI<input value={d.kpi ?? ''} onChange={e => set({ kpi: e.target.value })} /></label>
          <label>KPI target<input type="number" value={d.kpi_target ?? ''} onChange={e => set({ kpi_target: e.target.value === '' ? null : Number(e.target.value) })} /></label>
        </div>
      </div>}
      <span className="hint">Why: {p.proposal.rationale}</span>
      {err && <div className="msg err">{err}</div>}
      <div className="form-actions" style={{ marginTop: 4 }}>
        <button className="btn" data-testid="proposal-no" onClick={() => { const r = declineProposal(st.ws, conversation, turnId, p.id, st.me); actions.mutateWs(() => r.ws); setConversation(r.conversation); }}>Dismiss</button>
        <button className="btn" data-testid="proposal-edit" onClick={() => setEdit(v => !v)}>{edit ? 'Done editing' : 'Edit'}</button>
        <button className="btn primary" data-testid="proposal-yes" onClick={confirm}>Confirm</button>
      </div>
    </div>
  );
}

/** One aligned line under each answer: the numbers-checked badge and a "Sources" toggle; the sources open below it. */
function AnswerMeta({ t }: { t: Turn }) {
  const [open, setOpen] = useState(false);
  const tools = [...new Set(t.steps.map(s => TOOL_LABEL[s.name] ?? s.name))];
  const models = [...new Set(t.models ?? [])];
  const hasSources = tools.length > 0 || !!t.errorDetail || models.length > 0;
  if (!t.grounding && !hasSources) return null;
  return (
    <>
      <div className="meta">
        {t.grounding && (t.grounding.grounded
          ? <span className="check ok" data-testid="grounded" title="Every number in this answer matches the dashboard's own calculations.">✓ Numbers checked</span>
          : <span className="check warn" data-testid="ungrounded" title={`Not found in the dashboard's calculations: ${t.grounding.missing.join(', ')}`}>⚠ {t.grounding.missing.length} number{t.grounding.missing.length === 1 ? '' : 's'} couldn't be checked</span>)}
        {hasSources && <button className="toggle" aria-expanded={open} onClick={() => setOpen(o => !o)} data-testid="sources-toggle">Sources {open ? '▴' : '▾'}</button>}
      </div>
      {open && <div className="working sources" data-testid="sources">
        {tools.length > 0 && <div>Used: {tools.join(', ')}{t.prefetched?.length ? <span className="hint"> ({t.prefetched.length} fetched by the app before asking the AI)</span> : null}</div>}
        {models.length > 0 && <div className="model-line" data-testid="model-line">replied by {models.join(' → ')}</div>}
        {(t.steps.length > 0 || t.errorDetail) && <details className="raw"><summary>Raw tool results</summary>
          {t.steps.map((s, i) => (
            <div key={i} className="step"><code>{s.name}({JSON.stringify(s.args)})</code>{!s.ok && <span className="badge bad">error</span>}
              <pre>{JSON.stringify(s.result, null, 1).slice(0, 4000)}</pre></div>))}
          {t.errorDetail && <div className="step"><code>error from the server</code><pre data-testid="error-detail">{t.errorDetail}</pre></div>}
        </details>}
      </div>}
    </>
  );
}

export function CopilotPanel({ open, onClose, st, actions }: { open: boolean; onClose: () => void; st: AppState; actions: Actions }) {
  const [status, setStatus] = useState<Status>({ kind: 'checking' });
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState<string | null>(null);
  const [showStarters, setShowStarters] = useState(false);
  const kv = useMemo(() => browserKV(), []);
  // data changed (edits added / undone) → this dataset's cached answers are dropped
  const editsSig = st.ws.edits.map(e => e.id).join(',');
  const lastSig = useRef(editsSig);
  useEffect(() => { if (lastSig.current !== editsSig) { cacheClear(kv, st.active.key); lastSig.current = editsSig; } }, [editsSig, kv, st.active.key]);
  const chat = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // section-aware Ask: an "About" chip + up to 3 computed suggestions; nothing is sent until the person picks or types
  const [about, setAbout] = useState<About | null>(null);
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent<AskDetail>).detail; if (!d) return; setAbout(d.about); setQ(d.question ?? ''); setTimeout(() => input.current?.focus(), 50); };
    addEventListener(ASK_EVENT, f); return () => removeEventListener(ASK_EVENT, f);
  }, []);
  const suggestions = useMemo(() => (about ? suggestionsFor(about, st.ds, st.s, st.ws, st.me) : []), [about, st.ds, st.s, st.ws, st.me]);
  // the conversation lives in THIS browser (per dataset), never in the shared workspace
  const [conversation, setConv] = useState<CopilotState>(() => loadConversation(kv, st.active.key));
  const convRef = useRef(conversation);
  const setConversation = (c: CopilotState) => { convRef.current = c; setConv(c); saveConversation(kv, st.active.key, c); };
  const update = (fn: (c: CopilotState) => CopilotState) => setConversation(fn(convRef.current));
  const { turns, history } = conversation;
  const starters = useMemo(() => starterQuestions(st.ds, st.s).slice(0, 4), [st.ds, st.s]);
  const ctx: ToolContext = { ds: st.ds, s: st.s, ws: st.ws, asOf: st.asOf, datasetLabel: st.active.kind === 'original' ? 'Original dataset' : `Uploaded: ${st.active.fileName}`, ref: st.ref };

  useEffect(() => {
    if (!open || status.kind !== 'checking') return;
    fetch('/api/chat').then(async r => {
      const b = r.ok ? await r.json().catch(() => ({})) : {};
      if (r.ok && b.configured) setStatus({ kind: 'ready', model: String(b.model) });
      else setStatus({ kind: 'not-configured', reason: r.ok ? 'GEMINI_API_KEY is not set on the server.' : `The copilot server function is not reachable here (HTTP ${r.status}). It runs on Vercel.` });
    }).catch(() => setStatus({ kind: 'not-configured', reason: 'The copilot server function is not reachable here.' }));
  }, [open, status.kind]);
  // auto-scroll the thread (only the chat list, never the whole page) to the newest message
  const lastState = turns.at(-1)?.proposals.map(p => p.state).join() ?? '';
  useEffect(() => { const el = chat.current; if (el) el.scrollTop = el.scrollHeight; }, [turns.length, busy, lastState]);

  /** ask a question; `replace` = id of a failed turn being retried (it is replaced by the new attempt) */
  const ask = async (question: string, replace?: string) => {
    const text = question.trim();
    if (!text || busy) return;
    setLimit(null); setShowStarters(false);
    const previous = [...turns].reverse().find(t => t.id !== replace && t.answer) ?? null;
    const key = cacheKey({ question: about ? `${aboutLine(about)}\n${text}` : text, dataset: st.active.key, edits: st.ws.edits, asOf: st.asOf, assumptions: st.ws.assumptions, previous });
    const hit = cacheGet(kv, key);
    if (hit) { // same question, same data, edits, date and context: reuse the answer, no model call
      const c = fromCache(hit, history, uid('Q'));
      update(x => withTurn(replace ? removeTurn(x, replace) : x, c.turn, c.history)); setQ('');
      return;
    }
    const rc = rateCheck(kv);
    if (!rc.ok) { setLimit(rateMessage(rc.waitS)); return; } // the question stays in the box
    rateRecord(kv);
    setBusy(true); setQ('');
    if (replace) update(x => removeTurn(x, replace));
    const { turn, history: h } = await runTurn({ question: text, history, ctx, transport: httpTransport(), about });
    update(x => withTurn(x, turn, h));
    cachePut(kv, key, st.active.key, turn);
    if (turn.errorKind === 'not-configured') setStatus({ kind: 'not-configured', reason: 'GEMINI_API_KEY is not set on the server.' });
    setBusy(false);
  };
  const ready = status.kind === 'ready';

  return (
    <aside className={`copilot ${open ? '' : 'closed'}`} aria-hidden={!open} data-testid="copilot">
      <header>
        <h3>Copilot <span className="hint" title="Answers use the selected dataset and the Data up to date">· data up to {st.asOf}</span></h3>
        {st.active.kind === 'upload' && <span className="chip-upload" data-testid="copilot-upload-chip" title={st.active.fileName}>Uploaded data</span>}
        <span className="spacer" />
        {turns.length > 0 && <button className="btn small icon" title="New chat" aria-label="New chat" data-testid="new-chat"
          onClick={() => { if (confirm('Start a new chat? This conversation is cleared (it is kept in this browser only).')) { setConversation(EMPTY_CONVERSATION); setAbout(null); } }}>✎</button>}
        <button className="btn small" onClick={onClose}>Close</button>
      </header>
      {status.kind === 'not-configured' && (
        <div className="placeholder" data-testid="copilot-not-configured">
          <b>Copilot not configured.</b> {status.reason}
          <ol>
            <li>Get a free Gemini API key at Google AI Studio (aistudio.google.com → Get API key).</li>
            <li>In Vercel → your project → Settings → Environment Variables, add <code>GEMINI_API_KEY</code> (and optionally <code>GEMINI_MODEL</code>).</li>
            <li>Redeploy. The rest of the app works without it.</li>
          </ol>
          The copilot never shows canned or fake answers.
        </div>
      )}
      <div className="chat" ref={chat}>
        {ready && !turns.length && <div className="placeholder">Ask about this data as of {st.asOf}. Every number in an answer is checked against the dashboard's own calculations.</div>}
        {turns.map(t => (
          <div key={t.id} className="turn" data-testid="turn">
            {t.about && <div className="about-chip in-turn" data-testid="turn-about" title={aboutLine(t.about)}>About: {aboutLabel(t.about)}</div>}
            <div className="bubble-user">{t.question}{t.cached && <span className="cached" data-testid="cached" title="Same question, data, edits and date as an earlier answer in this browser: reused without calling the AI."> (cached answer)</span>}</div>
            <div className="bot">
              {t.error && <div className={`msg ${t.errorKind === 'busy' || t.errorKind === 'quota' ? 'info' : 'err'}`} data-testid="turn-error">{t.error}
                {t.errorKind && ['busy', 'failed', 'network', 'empty'].includes(t.errorKind) && <button className="btn small" style={{ marginLeft: 8 }} disabled={busy} onClick={() => ask(t.question, t.id)} data-testid="turn-retry">Retry</button>}
              </div>}
              {t.answer && <Markdown text={t.answer} />}
              {t.proposals.map(p => <ProposalCard key={p.id} turnId={t.id} p={p} st={st} actions={actions} conversation={conversation} setConversation={setConversation} />)}
              <AnswerMeta t={t} />
            </div>
          </div>))}
        {busy && <div className="thinking" data-testid="copilot-progress"><span className="dots"><i /><i /><i /></span> Thinking…</div>}
        {limit && <div className="msg info" data-testid="copilot-limit">{limit}</div>}
      </div>
      {about && (
        <div className="about-bar" data-testid="about-bar">
          <span className="about-chip" data-testid="about-chip" title={aboutLine(about)}>About: {aboutLabel(about)}<button aria-label="Remove" title="Remove" onClick={() => setAbout(null)} data-testid="about-remove">✕</button></span>
          {!q.trim() && suggestions.length > 0 && <div className="starters">{suggestions.map(s => <button key={s} className="chip" disabled={busy || !ready} onClick={() => ask(s)} data-testid="about-suggestion">{s}</button>)}</div>}
        </div>)}
      {ready && !about && (!turns.length || showStarters) && starters.length > 0 && (
        <div className="starters">{starters.map(s => <button key={s} className="chip" disabled={busy} onClick={() => ask(s)} data-testid="starter">{s}</button>)}</div>)}
      {ready && turns.length > 0 && !showStarters && starters.length > 0 && <button className="btn link small suggest" data-testid="show-starters" onClick={() => setShowStarters(true)}>Suggested questions</button>}
      <form className="ask" onSubmit={e => { e.preventDefault(); ask(q); }}>
        <textarea ref={input} value={q} onChange={e => setQ(e.target.value)} placeholder={ready ? 'Ask about this data… (Enter to send, Shift+Enter for a new line)' : 'Copilot not configured'} rows={2} disabled={!ready || busy}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(q); } }} data-testid="copilot-input" />
        <button className="btn primary" disabled={!ready || busy || !q.trim()} data-testid="copilot-send">Ask</button>
      </form>
    </aside>
  );
}
