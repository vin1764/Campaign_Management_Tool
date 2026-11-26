// The copilot conversation loop. The model runs on the server (/api/chat); TOOLS RUN HERE, in the browser, on the
// current dataset + edits + as-of date. Loop: send history → model returns text or function calls → run tools →
// send results back → repeat, at most `maxRounds` model calls per question.

import { aboutLine, sectionTools, type About } from './sections';
import { checkGrounding, type Grounding } from './grounding';
import { executeTool, toolDeclarations, type TaskProposal, type ToolContext } from './tools';
import { uid } from '../engine/uid';
import { PREFETCH_HEADER, routeQuestion } from './router';

export interface GPart {
  text?: string; thought?: boolean; thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
}
export interface GContent { role: 'user' | 'model'; parts: GPart[] }
export interface ChatRequest { contents: GContent[]; tools: ReturnType<typeof toolDeclarations>; context: string; final?: boolean }
export type ChatResponse = { ok: true; content: GContent; model?: string } | { ok: false; status: number; error: string; detail?: string; retryable?: boolean; quota?: boolean };
export type Transport = (req: ChatRequest) => Promise<ChatResponse>;

export interface ToolStep { name: string; args: unknown; ok: boolean; result: unknown }
export interface Proposal { id: string; proposal: TaskProposal; state: 'pending' | 'accepted' | 'declined' }
/** model calls per question (quota): the last one answers with tools off */
export const MAX_ROUNDS = 4;

export type TurnErrorKind = 'busy' | 'quota' | 'not-configured' | 'failed' | 'network' | 'round-cap' | 'empty';
export interface Turn {
  id: string; at: string; question: string; asOf: string; dataset: string;
  answer: string | null; steps: ToolStep[]; proposals: Proposal[]; grounding: Grounding | null;
  /** friendly, user-facing message (never raw provider JSON) */
  error: string | null;
  errorKind?: TurnErrorKind;
  /** raw error detail, shown only under "show working" */
  errorDetail?: string;
  /** model(s) that replied in this turn, in order (fallbacks show up here) */
  models?: string[];
  rounds: number;
  /** reused from this browser's answer cache (same question, data, edits, date) — no model call */
  cached?: boolean;
  /** tools the app ran before the first model call (router) */
  prefetched?: string[];
  /** the section the question was asked about (section-aware Ask) */
  about?: About;
}

/** User-facing messages. Raw provider errors are never shown here (they go to errorDetail → "show working"). */
export const MESSAGES: Record<TurnErrorKind, string> = {
  busy: 'The AI model is busy right now. Try again in a minute. (Your data and dashboard are unaffected.)',
  quota: "Today's free AI quota is used up, so the copilot can't answer until it resets (daily). Everything it would compute is on the dashboard: Overview (targets, pace, funnel), Channels (decisions and costs), Diagnose (bottleneck, leaks, signals). The copilot workflow is shown step by step in docs/DEMO.md.",
  'not-configured': 'Copilot not configured',
  failed: 'The copilot could not get an answer from the AI model. Try again; if it keeps failing, the details are under "show working". (Your data and dashboard are unaffected.)',
  network: "Can't reach the copilot server. Check your connection and try again. (Your data and dashboard are unaffected.)",
  'round-cap': `Stopped after ${MAX_ROUNDS} tool rounds without a final answer. Try a narrower question.`,
  empty: 'The model returned an empty answer. Try rephrasing the question.',
};
export const BUSY_RETRYING = 'The AI model is busy — retrying…';

export const MAX_HISTORY = 40;

/** Keep the last `max` contents, starting at a real user question (never at a dangling function response). */
export function trimHistory(h: GContent[], max = MAX_HISTORY): GContent[] {
  if (h.length <= max) return h;
  for (let i = h.length - max; i < h.length; i++) if (h[i].role === 'user' && h[i].parts.some(p => typeof p.text === 'string')) return h.slice(i);
  return [];
}

export const contextLine = (ctx: ToolContext) =>
  `Dataset: ${ctx.datasetLabel}. Event: ${ctx.s.event.event_name ?? 'unknown'}. Selected as-of date: ${ctx.asOf} (end of day, IST). Phase: ${ctx.s.phase}. Answer for this dataset and date only.`;

const realSleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export async function runTurn(o: {
  question: string; history: GContent[]; ctx: ToolContext; transport: Transport; maxRounds?: number;
  /** called when the model is busy and the client retries (to show "busy — retrying…") */
  onProgress?: (message: string) => void;
  /** client-side retry of a "busy" reply, after the server's own retries + fallbacks (default once, after 2 s) */
  busyRetries?: number; busyRetryDelayMs?: number; sleep?: (ms: number) => Promise<void>;
  /** run the obviously-needed tools here before the first model call (default on) */
  prefetch?: boolean;
  /** asked from a section's "Ask" button: its section id, entities and as-of travel with the question */
  about?: About | null;
}): Promise<{ turn: Turn; history: GContent[] }> {
  const maxRounds = o.maxRounds ?? MAX_ROUNDS;
  const sleep = o.sleep ?? realSleep;
  const turn: Turn = { id: uid('Q'), at: new Date().toISOString(), question: o.question, asOf: o.ctx.asOf, dataset: o.ctx.datasetLabel, answer: null, steps: [], proposals: [], grounding: null, error: null, rounds: 0, models: [], ...(o.about ? { about: o.about } : {}) };
  const fail = (kind: TurnErrorKind, detail?: string) => { turn.error = MESSAGES[kind]; turn.errorKind = kind; if (detail) turn.errorDetail = detail; return { turn, history: o.history }; };
  // zero-cost first step: run the tools the question obviously needs and hand their results to the model
  // a section's own tools come first (asked "about" a card), then the keyword router's; at most 4
  const pre = o.prefetch === false ? [] : [...new Set([...sectionTools(o.about), ...routeQuestion(o.question)])].slice(0, 4);
  const blocks: string[] = [];
  for (const name of pre) {
    const { ok, result } = executeTool(o.ctx, name, {});
    if (!ok) continue;
    turn.steps.push({ name, args: {}, ok, result });
    blocks.push(`${name}: ${JSON.stringify(result)}`);
  }
  if (blocks.length) turn.prefetched = turn.steps.map(s => s.name);
  const asked = o.about ? `${aboutLine(o.about)}\n${o.question}` : o.question;
  const firstText = blocks.length
    ? `${asked}\n\n${PREFETCH_HEADER} (computed by the app for this dataset and date; they ARE tool results of this conversation — use them, and call other tools only for anything they do not cover):\n${blocks.join('\n')}`
    : asked;
  const qIndex = o.history.length;
  const work: GContent[] = [...o.history, { role: 'user', parts: [{ text: firstText }] }];
  // the saved history keeps only the question (the pre-fetched data is re-computed for every question)
  const commit = () => trimHistory(work.map((c, i) => (i === qIndex ? { role: 'user' as const, parts: [{ text: asked }] } : c)));
  const tools = toolDeclarations();
  const context = contextLine(o.ctx);
  for (let round = 0; round < maxRounds; round++) {
    turn.rounds = round + 1;
    let res: ChatResponse | null = null;
    for (let retry = 0; ; retry++) {
      // last round: ask for an answer with tools off (live eval: the model kept querying until the round cap)
      const final = round === maxRounds - 1 && round > 0;
      try { res = await o.transport({ contents: trimHistory(work), tools, context, ...(final ? { final: true } : {}) }); }
      catch (e) { return fail('network', `Network error: ${(e as Error).message}`); }
      const busy = !res.ok && !res.quota && (res.retryable || res.status === 503 || res.status === 429);
      if (!busy || retry >= (o.busyRetries ?? 1)) break;
      o.onProgress?.(BUSY_RETRYING);
      await sleep(o.busyRetryDelayMs ?? 2000);
    }
    if (!res.ok) {
      const detail = `HTTP ${res.status} ${res.error}${res.detail ? ` — ${res.detail}` : ''}`;
      if (res.status === 501) return fail('not-configured', detail);
      if (res.quota) return fail('quota', detail);
      if (res.retryable || res.status === 503 || res.status === 429) return fail('busy', detail);
      return fail('failed', detail);
    }
    if (res.model) turn.models!.push(res.model);
    const content: GContent = { role: 'model', parts: Array.isArray(res.content?.parts) ? res.content.parts : [] };
    work.push(content);
    const calls = content.parts.filter(p => p.functionCall).map(p => p.functionCall!);
    if (!calls.length) {
      const text = content.parts.filter(p => typeof p.text === 'string' && !p.thought).map(p => p.text).join('').trim();
      if (!text) return fail('empty');
      turn.answer = text;
      // sources: this turn's tool results, the question, and the context line the model was given (dataset, event
      // name, as-of date) — e.g. "CampusFest 2025" in a help answer is not an unchecked number
      turn.grounding = checkGrounding(text, turn.steps.map(s => s.result), `${o.question}\n${context}`);
      return { turn, history: commit() };
    }
    const responses: GPart[] = [];
    for (const c of calls) {
      const { ok, result } = executeTool(o.ctx, c.name, c.args ?? {});
      turn.steps.push({ name: c.name, args: c.args ?? {}, ok, result });
      if (ok && c.name === 'propose_task') turn.proposals.push({ id: uid('P'), proposal: (result as { proposal: TaskProposal }).proposal, state: 'pending' });
      responses.push({ functionResponse: { id: c.id, name: c.name, response: { result } } });
    }
    work.push({ role: 'user', parts: responses });
  }
  return fail('round-cap', `round cap ${maxRounds}`);
}

/** Browser transport: POST to the serverless function. */
export const httpTransport = (url = '/api/chat'): Transport => async req => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) });
  let body: Record<string, unknown> = {};
  try { body = await r.json(); } catch { /* non-JSON (e.g. 404 page) */ }
  if (!r.ok) return { ok: false, status: r.status, error: String(body.error ?? `HTTP ${r.status}`), detail: body.detail ? String(body.detail) : undefined, retryable: body.retryable === true, quota: body.quota === true };
  return { ok: true, content: body.content as GContent, model: body.model as string | undefined };
};
