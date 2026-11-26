// The copilot conversation loop. The model runs on the server (/api/chat); TOOLS RUN HERE, in the browser, on the
// current dataset + edits + as-of date. Loop: send history → model returns text or function calls → run tools →
// send results back → repeat, at most `maxRounds` model calls per question.

import { checkGrounding, type Grounding } from './grounding';
import { executeTool, toolDeclarations, type TaskProposal, type ToolContext } from './tools';
import { uid } from '../engine/uid';

export interface GPart {
  text?: string; thought?: boolean; thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
}
export interface GContent { role: 'user' | 'model'; parts: GPart[] }
export interface ChatRequest { contents: GContent[]; tools: ReturnType<typeof toolDeclarations>; context: string }
export type ChatResponse = { ok: true; content: GContent; model?: string } | { ok: false; status: number; error: string; detail?: string };
export type Transport = (req: ChatRequest) => Promise<ChatResponse>;

export interface ToolStep { name: string; args: unknown; ok: boolean; result: unknown }
export interface Proposal { id: string; proposal: TaskProposal; state: 'pending' | 'accepted' | 'declined' }
export interface Turn {
  id: string; at: string; question: string; asOf: string; dataset: string;
  answer: string | null; steps: ToolStep[]; proposals: Proposal[]; grounding: Grounding | null; error: string | null; rounds: number;
}

export const MAX_ROUNDS = 6;
export const MAX_HISTORY = 40;

/** Keep the last `max` contents, starting at a real user question (never at a dangling function response). */
export function trimHistory(h: GContent[], max = MAX_HISTORY): GContent[] {
  if (h.length <= max) return h;
  for (let i = h.length - max; i < h.length; i++) if (h[i].role === 'user' && h[i].parts.some(p => typeof p.text === 'string')) return h.slice(i);
  return [];
}

export const contextLine = (ctx: ToolContext) =>
  `Dataset: ${ctx.datasetLabel}. Event: ${ctx.s.event.event_name ?? 'unknown'}. Selected as-of date: ${ctx.asOf} (end of day, IST). Phase: ${ctx.s.phase}. Answer for this dataset and date only.`;

export async function runTurn(o: { question: string; history: GContent[]; ctx: ToolContext; transport: Transport; maxRounds?: number }): Promise<{ turn: Turn; history: GContent[] }> {
  const maxRounds = o.maxRounds ?? MAX_ROUNDS;
  const turn: Turn = { id: uid('Q'), at: new Date().toISOString(), question: o.question, asOf: o.ctx.asOf, dataset: o.ctx.datasetLabel, answer: null, steps: [], proposals: [], grounding: null, error: null, rounds: 0 };
  const work: GContent[] = [...o.history, { role: 'user', parts: [{ text: o.question }] }];
  const tools = toolDeclarations();
  const context = contextLine(o.ctx);
  for (let round = 0; round < maxRounds; round++) {
    turn.rounds = round + 1;
    let res: ChatResponse;
    try { res = await o.transport({ contents: trimHistory(work), tools, context }); }
    catch (e) { res = { ok: false, status: 0, error: `Network error: ${(e as Error).message}` }; }
    if (!res.ok) { turn.error = res.status === 501 ? 'Copilot not configured' : `${res.error}${res.detail ? ` — ${res.detail}` : ''}`; return { turn, history: o.history }; }
    const content: GContent = { role: 'model', parts: Array.isArray(res.content?.parts) ? res.content.parts : [] };
    work.push(content);
    const calls = content.parts.filter(p => p.functionCall).map(p => p.functionCall!);
    if (!calls.length) {
      const text = content.parts.filter(p => typeof p.text === 'string' && !p.thought).map(p => p.text).join('').trim();
      if (!text) { turn.error = 'The model returned an empty answer.'; return { turn, history: o.history }; }
      turn.answer = text;
      turn.grounding = checkGrounding(text, turn.steps.map(s => s.result), o.question);
      return { turn, history: trimHistory(work) };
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
  turn.error = `Stopped after ${maxRounds} tool rounds without a final answer. Try a narrower question.`;
  return { turn, history: o.history };
}

/** Browser transport: POST to the serverless function. */
export const httpTransport = (url = '/api/chat'): Transport => async req => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) });
  let body: Record<string, unknown> = {};
  try { body = await r.json(); } catch { /* non-JSON (e.g. 404 page) */ }
  if (!r.ok) return { ok: false, status: r.status, error: String(body.error ?? `HTTP ${r.status}`), detail: body.detail ? String(body.detail) : undefined };
  return { ok: true, content: body.content as GContent, model: body.model as string | undefined };
};
