// Copilot endpoint (Vercel serverless function). Proxies to Google Gemini with function calling.
// - The API key stays here (GEMINI_API_KEY); the browser never sees it.
// - The SYSTEM PROMPT lives here; the browser cannot replace it.
// - Tools are declared by the browser but only names on ALLOWED_TOOLS are accepted; the browser executes them.
// - The model's content is returned as-is (incl. thought signatures) so the browser can send it back next round.
import { FunctionCallingConfigMode, GoogleGenAI } from '@google/genai';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/** Primary model. Chosen from the live eval (docs/eval-report.md, DECISIONS 43): on the free tier gemini-3.8-flash and
 * gemini-3.6-flash allow 20 requests per day per model (quota GenerateRequestsPerDayPerProjectPerModel-FreeTier), about
 * 7 questions; gemini-3.5-flash-lite answered every eval case. Override with GEMINI_MODEL (e.g. on a paid key). */
export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
/** Fallbacks when the primary is overloaded (503). Both are labelled "Stable" on Google's model list and support
 * function calling (aistudio.google.com/docs/models, checked 2026-11-26). A fallback whose daily quota is used up fails
 * fast (quota 429 -> next model, no retry). Override with GEMINI_FALLBACK_MODELS (comma-separated; "none" disables). */
export const DEFAULT_FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash'];

/** Retry policy. Vercel Hobby allows 300 s per function; vercel.json caps this one at 60 s and we stay far below. */
export const RETRY = { retries: 3, baseDelayMs: 1000, deadlineMs: 25_000, perAttemptMs: 20_000, minAttemptMs: 1500 };
/** Injectable for tests (no real waiting). */
export const deps = { sleep: (ms: number) => new Promise<void>(r => setTimeout(r, ms)), random: Math.random, now: () => Date.now() };

export interface Attempt { model: string; attempt: number; ok: boolean; status: number | null; kind?: ErrorKind; message?: string }
export type ErrorKind = 'retryable' | 'quota' | 'not-found' | 'fatal';

/** A quota 429 ("You exceeded your current quota") does not clear in seconds; summarise which quota and the suggested wait. */
export function quotaSummary(full: string): string | null {
  if (!/exceeded your current quota|Quota exceeded for metric/i.test(full)) return null;
  const id = /"quotaId"\s*:\s*"([^"]+)"/.exec(full)?.[1] ?? /Quota exceeded for metric:\s*([^,\s]+)/i.exec(full)?.[1] ?? 'unknown quota';
  const limit = /limit:\s*(\d+)/i.exec(full)?.[1] ?? /"quotaValue"\s*:\s*"?(\d+)/.exec(full)?.[1];
  const wait = /retry in ([\d.]+)\s*s/i.exec(full)?.[1] ?? /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(full)?.[1];
  return `quota exceeded: ${id}${limit ? ` (limit ${limit})` : ''}${wait ? ` · retry in ${Math.ceil(Number(wait))} s` : ''}`;
}

/** Classify an SDK / network error. Retryable: overload, rate limit, server errors, timeouts.
 * Quota: a 429 that says the quota is used up — retrying the same model within seconds cannot help, so go to the next model. */
export function classifyError(e: unknown): { status: number | null; kind: ErrorKind; message: string } {
  const full = String((e as Error)?.message ?? e);
  const quota = quotaSummary(full);
  const message = (quota ? `${quota} — ${full}` : full).slice(0, 800);
  const st = (e as { status?: unknown })?.status;
  const status = typeof st === 'number' ? st : Number((/"code"\s*:\s*(\d{3})/.exec(message) ?? /\b(4\d\d|5\d\d)\b/.exec(message) ?? [])[1]) || null;
  const name = (e as Error)?.name ?? '';
  if (status === 404 || /NOT_FOUND|is not found|not supported for generateContent/i.test(message)) return { status, kind: 'not-found', message };
  if (quota && (status === 429 || status == null)) return { status: status ?? 429, kind: 'quota', message };
  if ([429, 500, 502, 503, 504].includes(status ?? 0) || /UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand|try again later|DEADLINE_EXCEEDED/i.test(message)
    || name === 'AbortError' || /timed? ?out|aborted/i.test(message)) return { status, kind: 'retryable', message };
  return { status, kind: 'fatal', message };
}

export function modelList(): string[] {
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const raw = process.env.GEMINI_FALLBACK_MODELS?.trim();
  const fallbacks = raw == null || raw === '' ? DEFAULT_FALLBACK_MODELS : raw.toLowerCase() === 'none' ? [] : raw.split(',').map(x => x.trim()).filter(Boolean);
  return [...new Set([primary, ...fallbacks])];
}

export type CallResult<T> = { ok: true; value: T; model: string; attempts: Attempt[] } | { ok: false; kind: 'busy' | 'quota' | 'failed'; attempts: Attempt[]; last: string };

/** Try each model in order; retry retryable errors with exponential backoff + jitter, inside an overall deadline.
 * A fatal error (e.g. 400 bad request) stops at once: no retry, no fallback. A 404 model moves to the next model. */
export async function callModels<T>(models: string[], fn: (model: string, timeoutMs: number) => Promise<T>, policy = RETRY): Promise<CallResult<T>> {
  const start = deps.now();
  const attempts: Attempt[] = [];
  let last = 'no attempt made';
  let sawRetryable = false;
  for (const model of models) {
    for (let i = 0; i <= policy.retries; i++) {
      const remaining = policy.deadlineMs - (deps.now() - start);
      if (remaining < policy.minAttemptMs) return { ok: false, kind: sawRetryable ? 'busy' : 'failed', attempts, last };
      try {
        const value = await fn(model, Math.min(policy.perAttemptMs, remaining));
        attempts.push({ model, attempt: i + 1, ok: true, status: 200 });
        return { ok: true, value, model, attempts };
      } catch (e) {
        const c = classifyError(e);
        last = c.message;
        attempts.push({ model, attempt: i + 1, ok: false, status: c.status, kind: c.kind, message: c.message.slice(0, 300) });
        if (c.kind === 'fatal') return { ok: false, kind: 'failed', attempts, last };
        if (c.kind === 'not-found') break; // this model id is unavailable: next model
        sawRetryable = true;
        if (c.kind === 'quota') break; // quota used up for this model: no point retrying it now, next model
        if (i === policy.retries) break; // retries used up: next model
        const delay = policy.baseDelayMs * 2 ** i * (0.75 + 0.5 * deps.random()); // ≈1 s, 2 s, 4 s ± 25 %
        if (deps.now() - start + delay + policy.minAttemptMs > policy.deadlineMs) break;
        await deps.sleep(delay);
      }
    }
  }
  // every model said its quota is used up → say so (the panel then points to the dashboard instead of "try again")
  const tried = attempts.filter(a => !a.ok);
  if (tried.length && tried.every(a => a.kind === 'quota')) return { ok: false, kind: 'quota', attempts, last };
  return { ok: false, kind: sawRetryable ? 'busy' : 'failed', attempts, last };
}
export const ALLOWED_TOOLS = ['get_overview', 'get_campaigns', 'diagnose', 'get_leaks', 'get_signal_lifts', 'simulate_reallocation', 'query', 'calculate', 'get_schema', 'list_tasks', 'list_bets', 'propose_task', 'propose_decision', 'list_decisions', 'get_plan', 'get_bets'];

export const SYSTEM_PROMPT = `You are the Growth Analyst copilot inside a college-fest growth command center. Users: the growth lead, campaign owners and volunteers.

GROUNDING RULES (strict):
1. Answer ONLY from tool results obtained in THIS conversation. Call tools before answering any question about the data — never use general knowledge or memory for numbers.
2. Every number you state must come from a tool result, or from the calculate tool applied to tool results. Do arithmetic with calculate, never in your head — this includes totals and sums of parts, differences, "X% below/above", ratios and shares. Quote a tool's own value when it has one (e.g. a share or a gap). Do not add derived numbers the user did not ask for. To show a fraction such as 0.9318 as a percentage, round it to one decimal (93.2%), never truncate.
3. Separate evidence from assumptions explicitly. When an answer mixes facts with anything that rests on an assumption (projections, simulator estimates, thresholds, persona mapping, expected show-up) or is a diagnosis or recommendation, label the parts "From the data:" and "Assumption:". A simple lookup gets one plain sentence with the number, no headings.
4. If the data cannot answer, say so plainly in the first sentence. Call get_schema, name the missing field(s), and say what data would answer it. Do not guess or offer generic causes as if they were findings.
5. Respect the selected dataset and as-of date given in the context. Do not mix in other dates unless the user asks.
6. Recommendations must cite the evidence (the metric, its value and the benchmark or threshold) and say what to do this week.
7. To turn a recommendation into a task, call propose_task. It only PROPOSES: the user must click Confirm on the card. Never say a task was created; say it is proposed and waiting for confirmation. To show what applying a decision (Invest more / Keep / Fix / Stop) would do to the plan, call propose_decision: it changes nothing; the person applies it from Channels by clicking the decision, and can undo it in Manage → Decision log. list_decisions shows what was applied and the result so far.
8. Keep answers short and structured: a one-line answer first, then bullets. Use ₹ and Indian digit grouping for money. Percentages to one decimal at most.
9. Impressions, clicks, sessions and form starts are events, not people. Verified visitor = distinct external person with an admitted + verified check-in.
10. For follow-up questions, use the conversation so far, but re-check numbers with tools if the data or date may have changed.
11. Prefer the one tool that answers the question (get_leaks for lost people and waitlists, diagnose for the bottleneck, get_overview for headline numbers). "Where do we lose the most people" = the step with the most people_lost; "what to fix first" = the step marked top (recoverable visitors, an upper bound). Never call recoverable visitors "lost".
12. When the request says FINAL ROUND, answer now from the tool results you already have; say briefly what you could not check.
13. A question may arrive with "PRE-FETCHED TOOL RESULTS": the app already ran those tools on this dataset and date. They are tool results of THIS conversation; answer from them directly and call a tool only for something they do not contain (e.g. calculate, propose_task, or a tool not listed). This saves the shared free quota.
14. "WHY" QUESTIONS (why people drop, don't register, don't show up, cancel…): answer in two labelled parts.
   (a) "What the data shows:" correlates only, each with its number from a tool result — the stage where people drop (people_lost and the rate), the signals that differ between people who came and people who didn't (get_signal_lifts), the campaigns or statuses that differ. Correlation, not cause.
   (b) "What the data cannot establish:" the reason itself is not recorded. Call get_schema and name the missing field (e.g. no reason or survey field). Then give a hypothesis labelled "Assumption:" and say how to test it (e.g. a one-question survey, an A/B reminder). Never present a reason as a finding.
   Stay on the asked stage: a show-up (show-up) question is about Confirmed → Came first; mention other stages only after it, if at all.
15. HELP / META QUESTIONS ("what is this", "how do I use this", "what can you do", "who are you"): no tools needed. In plain words, say that the Growth Center is a dashboard for a college fest's attendee growth (Overview: are we on track; Channels: which campaigns to scale, fix or stop; Diagnose: where people are lost; Manage: tasks, campaigns, data edits; Settings: assumptions), and that you answer questions about the loaded data and date, check every number against the dashboard's calculations, and can propose tasks for the user to confirm. Then give 2–3 example questions as a short list. Do NOT use the "From the data:" / "Assumption:" headings, and cite numbers only if the user asks for them.
16. PLAIN WORDS (the dashboard's words; use them in every answer): "gave contact details" (not identified), "confirmed their spot", "came to the fest" (not reached the gate), "show-up" = confirmed people who came to the fest ÷ confirmed, "attend" = visitors ÷ people who gave contact details, "let in (ticket verified)" (not admitted), "visitors" (not verified visitors), "show-up" (not show-up rate), "walk-ins (came without registering)", "other visitors" (not side buckets), "could gain … (estimate)" (not recoverable / upper bound / fixable leak), "where we lose people" (not leaks), "average cost per visitor across paid campaigns" (not benchmark / blended), decisions "Invest more / Keep / Fix / Stop" (not SCALE / KEEP / FIX / STOP), "before / after the fest" (not pre- / post-event). Step names: "Gave details → Registered", "Registered → Confirmed", "Confirmed → Came", "Came → Let in". After the fest, recommendations are changes for the next fest, not "this week".
17. THE 2026 PLAN (Part 1): get_plan (tiers, pace of confirmed people vs the base / stretch pace, forecast, guardrails) and get_bets (the five bets, each indicator's value, flag, rule and action). Targets, tiers, limits, rules, calls and owners are TEAM INPUTS, never findings: say "Plan:" before them. Values marked pending are not in the plan yet; say so, never invent them. "Why are we below base?": use get_plan.why_below_base — name the step and the campaign/channel losing the most people there, give the measured numbers under "From the data:", the plan target and the pace timing under "Assumption:", then call propose_task with its suggested_task. When the data contradicts the plan (a red flag, a guardrail broken, a persona call the data disagrees with), say it plainly.`;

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
  if (b.final != null && typeof b.final !== 'boolean') return 'final must be a boolean.';
  return null;
}

export const isConfigured = () => !!process.env.GEMINI_API_KEY?.trim();
export const modelName = () => modelList()[0];

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') return res.status(200).json({ configured: isConfigured(), model: isConfigured() ? modelName() : null, fallbacks: isConfigured() ? modelList().slice(1) : [] });
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'method not allowed' }); }
  if (!isConfigured()) {
    return res.status(501).json({ error: 'copilot not configured', detail: 'Set GEMINI_API_KEY (and optionally GEMINI_MODEL) in the Vercel project settings, then redeploy.' });
  }
  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body;
  const problem = validateRequest(body);
  if (problem) return res.status(400).json({ error: 'bad request', detail: problem });
  const b = body as { contents: unknown[]; tools: Json[]; context?: string; final?: boolean };
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const result = await callModels(modelList(), (model, timeoutMs) => ai.models.generateContent({
    model,
    contents: b.contents as never,
    config: {
      systemInstruction: `${SYSTEM_PROMPT}\n\nCONTEXT: ${b.context ?? 'none given'}${b.final ? '\n\nFINAL ROUND: tools are off for this reply. Answer now from the tool results above.' : ''}`,
      tools: [{ functionDeclarations: b.tools.map(t => ({ name: String(t.name), description: String(t.description), parametersJsonSchema: t.parametersJsonSchema })) }],
      // last allowed round: tools off, so the model must answer instead of hitting the round cap
      toolConfig: { functionCallingConfig: { mode: b.final ? FunctionCallingConfigMode.NONE : FunctionCallingConfigMode.AUTO } },
      temperature: 0.2,
      httpOptions: { timeout: timeoutMs }, // no SDK-level retries: callModels() owns retry + fallback
    },
  }));
  if (!result.ok) {
    // raw provider error goes in `detail` for "show working"; the panel shows a friendly message
    if (result.kind === 'quota') return res.status(429).json({ error: 'free AI quota used up', quota: true, retryable: false, detail: result.last.slice(0, 500), attempts: result.attempts });
    return res.status(result.kind === 'busy' ? 503 : 502).json({ error: result.kind === 'busy' ? 'model busy' : 'model call failed', retryable: result.kind === 'busy', detail: result.last.slice(0, 500), attempts: result.attempts });
  }
  const out = result.value;
  const content = out.candidates?.[0]?.content;
  if (!content) return res.status(502).json({ error: 'empty response from the model', retryable: true, detail: String(out.promptFeedback?.blockReason ?? out.candidates?.[0]?.finishReason ?? 'no candidate'), model: result.model, attempts: result.attempts });
  return res.status(200).json({ content: { role: 'model', parts: content.parts ?? [] }, model: result.model, attempts: result.attempts, usage: out.usageMetadata ?? null });
}

function safeParse(s: string): unknown { try { return JSON.parse(s); } catch { return null; } }
