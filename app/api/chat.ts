// Copilot endpoint (Vercel serverless function). Proxies to Google Gemini with function calling.
// - The API key stays here (GEMINI_API_KEY); the browser never sees it.
// - The SYSTEM PROMPT lives here; the browser cannot replace it.
// - Tools are declared by the browser but only names on ALLOWED_TOOLS are accepted; the browser executes them.
// - The model's content is returned as-is (incl. thought signatures) so the browser can send it back next round.
import { FunctionCallingConfigMode, GoogleGenAI } from '@google/genai';
import type { VercelRequest, VercelResponse } from '@vercel/node';

export const DEFAULT_MODEL = 'gemini-3.8-flash';
export const ALLOWED_TOOLS = ['get_overview', 'get_campaigns', 'diagnose', 'get_leaks', 'get_signal_lifts', 'simulate_reallocation', 'query', 'calculate', 'get_schema', 'list_tasks', 'list_bets', 'propose_task'];

export const SYSTEM_PROMPT = `You are the Growth Analyst copilot inside a college-fest growth command center. Users: the growth lead, campaign owners and volunteers.

GROUNDING RULES (strict):
1. Answer ONLY from tool results obtained in THIS conversation. Call tools before answering any question about the data — never use general knowledge or memory for numbers.
2. Every number you state must come from a tool result, or from the calculate tool applied to tool results. Do arithmetic with calculate, never in your head.
3. Separate evidence from assumptions explicitly. Use the labels "From the data:" for facts from tools, and "Assumption:" for anything that rests on an assumption (projections, simulator estimates, thresholds, persona mapping, expected show-up).
4. If the data cannot answer, say so plainly in the first sentence. Call get_schema, name the missing field(s), and say what data would answer it. Do not guess or offer generic causes as if they were findings.
5. Respect the selected dataset and as-of date given in the context. Do not mix in other dates unless the user asks.
6. Recommendations must cite the evidence (the metric, its value and the benchmark or threshold) and say what to do this week.
7. To turn a recommendation into a task, call propose_task. It only PROPOSES: the user must click Yes. Never say a task was created; say it is proposed and waiting for confirmation.
8. Keep answers short and structured: a one-line answer first, then bullets. Use ₹ and Indian digit grouping for money. Percentages to one decimal at most.
9. Impressions, clicks, sessions and form starts are events, not people. Verified visitor = distinct external person with an admitted + verified check-in.
10. For follow-up questions, use the conversation so far, but re-check numbers with tools if the data or date may have changed.`;

const MAX_BODY_CHARS = 600_000;
const MAX_CONTENTS = 80;
const PART_KEYS = new Set(['text', 'thought', 'thoughtSignature', 'functionCall', 'functionResponse']);

type Json = Record<string, unknown>;

/** Validate the browser's request. Returns an error message or null. Exported for tests. */
export function validateRequest(body: unknown): string | null {
  if (!body || typeof body !== 'object') return 'Body must be a JSON object.';
  const b = body as Json;
  if (JSON.stringify(b).length > MAX_BODY_CHARS) return 'Request too large.';
  if (!Array.isArray(b.contents) || !b.contents.length || b.contents.length > MAX_CONTENTS) return `contents must be a non-empty array of at most ${MAX_CONTENTS} items.`;
  for (const c of b.contents as Json[]) {
    if (!c || (c.role !== 'user' && c.role !== 'model') || !Array.isArray(c.parts)) return 'Each content needs role user|model and a parts array.';
    for (const p of c.parts as Json[]) {
      if (!p || typeof p !== 'object') return 'Each part must be an object.';
      for (const k of Object.keys(p)) if (!PART_KEYS.has(k)) return `Part field "${k}" is not allowed.`;
    }
  }
  if (!Array.isArray(b.tools) || b.tools.length > ALLOWED_TOOLS.length) return 'tools must be an array of declarations.';
  for (const t of b.tools as Json[]) {
    if (!t || typeof t.name !== 'string' || !ALLOWED_TOOLS.includes(t.name)) return `Tool "${t?.name}" is not allowed.`;
    if (typeof t.description !== 'string' || t.description.length > 2000) return `Tool "${t.name}" needs a description under 2000 characters.`;
    if (!t.parametersJsonSchema || typeof t.parametersJsonSchema !== 'object') return `Tool "${t.name}" needs parametersJsonSchema.`;
  }
  if (b.context != null && (typeof b.context !== 'string' || b.context.length > 600)) return 'context must be a short string.';
  return null;
}

export const isConfigured = () => !!process.env.GEMINI_API_KEY?.trim();
export const modelName = () => process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') return res.status(200).json({ configured: isConfigured(), model: isConfigured() ? modelName() : null });
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'method not allowed' }); }
  if (!isConfigured()) {
    return res.status(501).json({ error: 'copilot not configured', detail: 'Set GEMINI_API_KEY (and optionally GEMINI_MODEL) in the Vercel project settings, then redeploy.' });
  }
  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body;
  const problem = validateRequest(body);
  if (problem) return res.status(400).json({ error: 'bad request', detail: problem });
  const b = body as { contents: unknown[]; tools: Json[]; context?: string };
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const out = await ai.models.generateContent({
      model: modelName(),
      contents: b.contents as never,
      config: {
        systemInstruction: `${SYSTEM_PROMPT}\n\nCONTEXT: ${b.context ?? 'none given'}`,
        tools: [{ functionDeclarations: b.tools.map(t => ({ name: String(t.name), description: String(t.description), parametersJsonSchema: t.parametersJsonSchema })) }],
        toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO } },
        temperature: 0.2,
      },
    });
    const content = out.candidates?.[0]?.content;
    if (!content) return res.status(502).json({ error: 'empty response from the model', detail: String(out.promptFeedback?.blockReason ?? out.candidates?.[0]?.finishReason ?? 'no candidate') });
    return res.status(200).json({ content: { role: 'model', parts: content.parts ?? [] }, model: modelName(), usage: out.usageMetadata ?? null });
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    const status = /\b429\b|quota|rate/i.test(msg) ? 429 : 502;
    return res.status(status).json({ error: status === 429 ? 'rate limited by the model provider' : 'model call failed', detail: msg.slice(0, 500) });
  }
}

function safeParse(s: string): unknown { try { return JSON.parse(s); } catch { return null; } }
