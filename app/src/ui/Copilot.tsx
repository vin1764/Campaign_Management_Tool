// Copilot side panel (every screen). The model runs on the server; tools run here on the current data + date.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { httpTransport, runTurn, type Turn } from '../copilot/loop';
import { acceptProposal, declineProposal, EMPTY_CONVERSATION, loadConversation, proposalToDraft, removeTurn, saveConversation, withTurn, type CopilotState } from '../copilot/session';
import { starterQuestions } from '../copilot/starters';
import { browserKV, cacheClear, cacheGet, cacheKey, cachePut, fromCache, rateCheck, rateMessage, rateRecord } from '../copilot/guard';
import { uid } from '../engine/uid';
import type { ToolContext } from '../copilot/tools';
import type { TaskDraft } from '../engine/workspace';
import type { Actions, AppState } from '../state/useApp';

type Status = { kind: 'checking' } | { kind: 'ready'; model: string } | { kind: 'not-configured'; reason: string };

/** minimal, safe rendering: paragraphs, "- " bullets and **bold** (React escapes everything else) */
function Answer({ text }: { text: string }) {
  const lines = text.split('\n');
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith('**') && x.endsWith('**') ? <b key={i}>{x.slice(2, -2)}</b> : <Fragment key={i}>{x}</Fragment>));
  return <div className="answer">{lines.map((l, i) => {
    const t = l.trim();
    if (!t) return null;
    if (/^[-*•]\s+/.test(t)) return <div key={i} className="bullet">• {inline(t.replace(/^[-*•]\s+/, ''))}</div>;
    return <p key={i}>{inline(t.replace(/^#+\s*/, ''))}</p>;
  })}</div>;
}

function ProposalCard({ turnId, p, st, actions, conversation, setConversation }: { turnId: string; p: Turn['proposals'][number]; st: AppState; actions: Actions; conversation: CopilotState; setConversation: (c: CopilotState) => void }) {
  const [d, setD] = useState<TaskDraft>(() => proposalToDraft(p.proposal));
  const [err, setErr] = useState<string | null>(null);
  if (p.state !== 'pending') return <div className={`msg ${p.state === 'accepted' ? 'ok' : 'info'}`} data-testid="proposal-done">{p.state === 'accepted' ? `Task created (by copilot, confirmed by you): “${d.title}” — see Manage → Tasks.` : `Declined: “${d.title}”. Nothing was created.`}</div>;
  const set = (x: Partial<TaskDraft>) => setD({ ...d, ...x });
  return (
    <div className="proposal" data-testid="proposal-card">
      <b>Proposed task — create it?</b>
      <label>Title<input value={d.title} onChange={e => set({ title: e.target.value })} /></label>
      <div className="row2">
        <label>Owner<input value={d.owner} onChange={e => set({ owner: e.target.value })} data-testid="proposal-owner" /></label>
        <label>Deadline<input type="date" value={d.due ?? ''} onChange={e => set({ due: e.target.value || null })} /></label>
      </div>
      <label>Campaign<select value={d.campaign_id ?? ''} onChange={e => set({ campaign_id: e.target.value || null })}><option value="">— none —</option>{st.s.campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
      <div className="row2">
        <label>KPI<input value={d.kpi ?? ''} onChange={e => set({ kpi: e.target.value })} /></label>
        <label>KPI target<input type="number" value={d.kpi_target ?? ''} onChange={e => set({ kpi_target: e.target.value === '' ? null : Number(e.target.value) })} /></label>
      </div>
      <span className="hint">Why: {p.proposal.rationale}</span>
      {err && <div className="msg err">{err}</div>}
      <div className="row">
        <button className="btn primary small" data-testid="proposal-yes" onClick={() => {
          if (!d.title.trim() || !d.owner.trim()) { setErr('Title and owner are required.'); return; }
          try { const r = acceptProposal(st.ws, conversation, turnId, p.id, { ...d, title: d.title.trim() }, st.me); actions.mutateWs(() => r.ws); setConversation(r.conversation); } catch (e) { setErr((e as Error).message); }
        }}>Yes, create task</button>
        <button className="btn small" data-testid="proposal-no" onClick={() => { const r = declineProposal(st.ws, conversation, turnId, p.id, st.me); actions.mutateWs(() => r.ws); setConversation(r.conversation); }}>No</button>
      </div>
    </div>
  );
}

export function CopilotPanel({ open, onClose, st, actions }: { open: boolean; onClose: () => void; st: AppState; actions: Actions }) {
  const [status, setStatus] = useState<Status>({ kind: 'checking' });
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [limit, setLimit] = useState<string | null>(null);
  const kv = useMemo(() => browserKV(), []);
  // data changed (edits added / undone) → this dataset's cached answers are dropped
  const editsSig = st.ws.edits.map(e => e.id).join(',');
  const lastSig = useRef(editsSig);
  useEffect(() => { if (lastSig.current !== editsSig) { cacheClear(kv, st.active.key); lastSig.current = editsSig; } }, [editsSig, kv, st.active.key]);
  const chat = useRef<HTMLDivElement>(null);
  // the conversation lives in THIS browser (per dataset), never in the shared workspace
  const [conversation, setConv] = useState<CopilotState>(() => loadConversation(kv, st.active.key));
  const convRef = useRef(conversation);
  const setConversation = (c: CopilotState) => { convRef.current = c; setConv(c); saveConversation(kv, st.active.key, c); };
  const update = (fn: (c: CopilotState) => CopilotState) => setConversation(fn(convRef.current));
  const { turns, history } = conversation;
  const starters = useMemo(() => starterQuestions(st.ds, st.s), [st.ds, st.s]);
  const ctx: ToolContext = { ds: st.ds, s: st.s, ws: st.ws, asOf: st.asOf, datasetLabel: st.active.kind === 'original' ? 'Original dataset' : `Uploaded: ${st.active.fileName}` };

  useEffect(() => {
    if (!open || status.kind !== 'checking') return;
    fetch('/api/chat').then(async r => {
      const b = r.ok ? await r.json().catch(() => ({})) : {};
      if (r.ok && b.configured) setStatus({ kind: 'ready', model: String(b.model) });
      else setStatus({ kind: 'not-configured', reason: r.ok ? 'GEMINI_API_KEY is not set on the server.' : `The copilot server function is not reachable here (HTTP ${r.status}). It runs on Vercel.` });
    }).catch(() => setStatus({ kind: 'not-configured', reason: 'The copilot server function is not reachable here.' }));
  }, [open, status.kind]);
  // scroll only the chat list (scrollIntoView would also scroll the whole page)
  useEffect(() => { const el = chat.current; if (el) el.scrollTop = el.scrollHeight; }, [turns.length, busy]);

  /** ask a question; `replace` = id of a failed turn being retried (it is replaced by the new attempt) */
  const ask = async (question: string, replace?: string) => {
    const text = question.trim();
    if (!text || busy) return;
    setLimit(null);
    const previous = [...turns].reverse().find(t => t.id !== replace && t.answer) ?? null;
    const key = cacheKey({ question: text, dataset: st.active.key, edits: st.ws.edits, asOf: st.asOf, assumptions: st.ws.assumptions, previous });
    const hit = cacheGet(kv, key);
    if (hit) { // same question, same data, edits, date and context: reuse the answer, no model call
      const c = fromCache(hit, history, uid('Q'));
      update(x => withTurn(replace ? removeTurn(x, replace) : x, c.turn, c.history)); setQ('');
      return;
    }
    const rc = rateCheck(kv);
    if (!rc.ok) { setLimit(rateMessage(rc.waitS)); return; } // the question stays in the box
    rateRecord(kv);
    setBusy(true); setQ(''); setProgress(null);
    if (replace) update(x => removeTurn(x, replace));
    const { turn, history: h } = await runTurn({ question: text, history, ctx, transport: httpTransport(), onProgress: setProgress });
    update(x => withTurn(x, turn, h));
    cachePut(kv, key, st.active.key, turn);
    if (turn.errorKind === 'not-configured') setStatus({ kind: 'not-configured', reason: 'GEMINI_API_KEY is not set on the server.' });
    setBusy(false); setProgress(null);
  };

  return (
    <aside className={`copilot ${open ? '' : 'closed'}`} aria-hidden={!open} data-testid="copilot">
      <header>
        <h3>Copilot</h3>
        <span className="hint" title="answers use this dataset and date">{st.asOf}</span>
        <span className="spacer" />
        {turns.length > 0 && <button className="btn small" onClick={() => { if (confirm('Clear this conversation? (It is kept in this browser only.)')) setConversation(EMPTY_CONVERSATION); }}>Clear</button>}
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
        {status.kind === 'ready' && !turns.length && (
          <div className="placeholder">Ask about this dataset as of {st.asOf}. Answers use tools on the live data; every number is checked against the tool results.</div>
        )}
        {turns.map(t => (
          <div key={t.id} className="turn" data-testid="turn">
            <div className="q">{t.question}<span className="hint"> · {t.dataset}, as of {t.asOf}</span>{t.cached && <span className="badge" data-testid="cached" title="Same question, data, edits and date as an earlier answer in this browser: reused without calling the AI."> (cached answer)</span>}</div>
            {t.error && <div className={`msg ${t.errorKind === 'busy' || t.errorKind === 'quota' ? 'info' : 'err'}`} data-testid="turn-error">{t.error}
              {t.errorKind && ['busy', 'failed', 'network', 'empty'].includes(t.errorKind) && <button className="btn small" style={{ marginLeft: 8 }} disabled={busy} onClick={() => ask(t.question, t.id)} data-testid="turn-retry">Retry</button>}
            </div>}
            {t.answer && <Answer text={t.answer} />}
            {t.grounding && (t.grounding.grounded
              ? <span className="badge ok" data-testid="grounded" title={`${t.grounding.checked} number(s) checked against this turn's tool results`}>grounded ✓</span>
              : <span className="badge bad" data-testid="ungrounded" title={t.grounding.missing.join(', ')}>{t.grounding.missing.length} number{t.grounding.missing.length === 1 ? '' : 's'} not found in tool results</span>)}
            {(t.steps.length > 0 || t.errorDetail) && (
              <details className="working"><summary>show working ({t.steps.length} tool call{t.steps.length === 1 ? '' : 's'}{t.prefetched?.length ? `, ${t.prefetched.length} pre-fetched by the app` : ''}{t.errorDetail ? ', error details' : ''})</summary>
                {t.steps.map((s, i) => (
                  <div key={i} className="step"><code>{s.name}({JSON.stringify(s.args)})</code>{!s.ok && <span className="badge bad">error</span>}
                    <pre>{JSON.stringify(s.result, null, 1).slice(0, 4000)}</pre></div>))}
                {t.errorDetail && <div className="step"><code>error from the server</code><pre data-testid="error-detail">{t.errorDetail}</pre></div>}
              </details>)}
            {t.models && t.models.length > 0 && <div className="model-line" data-testid="model-line">replied by {[...new Set(t.models)].join(' → ')}</div>}
            {t.proposals.map(p => <ProposalCard key={p.id} turnId={t.id} p={p} st={st} actions={actions} conversation={conversation} setConversation={setConversation} />)}
          </div>))}
        {limit && <div className="msg info" data-testid="copilot-limit">{limit}</div>}
        {busy && <div className={progress ? 'msg info' : 'hint'} data-testid="copilot-progress">{progress ?? 'Thinking — the copilot is calling tools on the data…'}</div>}
      </div>
      <div className="starters">
        {starters.map(s => <button key={s} className="chip" disabled={busy || status.kind !== 'ready'} onClick={() => ask(s)} data-testid="starter">{s}</button>)}
      </div>
      <form className="ask" onSubmit={e => { e.preventDefault(); ask(q); }}>
        <textarea value={q} onChange={e => setQ(e.target.value)} placeholder={status.kind === 'ready' ? 'Ask about this data…' : 'Copilot not configured'} rows={2} disabled={status.kind !== 'ready' || busy}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(q); } }} data-testid="copilot-input" />
        <button className="btn primary" disabled={status.kind !== 'ready' || busy || !q.trim()} data-testid="copilot-send">Ask</button>
      </form>
    </aside>
  );
}
