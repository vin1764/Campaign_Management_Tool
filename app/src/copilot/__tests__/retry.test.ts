// Server-side retry + model fallback (api/chat.ts) with a mocked SDK, and the client's friendly handling. Offline.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDataset, type SourcePack } from '../../engine/data';
import { snapshot } from '../../engine/metrics';
import { seedWorkspace } from '../../engine/workspace';
import { BUSY_RETRYING, MESSAGES, runTurn, type ChatResponse } from '../loop';
import { toolDeclarations, type ToolContext } from '../tools';

const OVERLOADED = '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}';
const apiError = (status: number, message: string) => Object.assign(new Error(message), { name: 'ApiError', status });
const OK = (text = 'hello') => ({ candidates: [{ content: { role: 'model', parts: [{ text }] } }], usageMetadata: {} });
const body = { contents: [{ role: 'user', parts: [{ text: 'hi' }] }], tools: toolDeclarations(), context: 'x' };

type Script = (model: string) => unknown;
async function loadHandler(script: Script[], env: Record<string, string> = {}) {
  vi.resetModules();
  const calls: string[] = [];
  let i = 0;
  const generateContent = vi.fn(async (arg: { model: string; config: { httpOptions?: { timeout?: number } } }) => {
    calls.push(arg.model);
    const out = script[Math.min(i++, script.length - 1)](arg.model);
    if (out instanceof Error) throw out;
    return out;
  });
  vi.doMock('@google/genai', () => ({ GoogleGenAI: class { models = { generateContent }; }, FunctionCallingConfigMode: { AUTO: 'AUTO', NONE: 'NONE' } }));
  Object.assign(process.env, { GEMINI_API_KEY: 'test-key-not-real', ...env });
  const mod = await import('../../../api/chat');
  const slept: number[] = [];
  let clock = 0;
  mod.deps.sleep = async (ms: number) => { slept.push(ms); clock += ms; };
  mod.deps.random = () => 0.5;
  mod.deps.now = () => clock;
  const call = async () => {
    const out: { code?: number; body?: any } = {};
    const res: any = { status(c: number) { out.code = c; return res; }, json(b: unknown) { out.body = b; return res; }, setHeader() {} };
    await mod.default({ method: 'POST', body } as any, res);
    return out;
  };
  return { mod, call, calls, slept, generateContent, advance: (ms: number) => { clock += ms; } };
}

beforeEach(() => { delete process.env.GEMINI_MODEL; delete process.env.GEMINI_FALLBACK_MODELS; });
afterEach(() => { delete process.env.GEMINI_API_KEY; delete process.env.GEMINI_MODEL; delete process.env.GEMINI_FALLBACK_MODELS; vi.doUnmock('@google/genai'); vi.resetModules(); });

describe('server: retry with backoff, then model fallback', () => {
  it('503 (the live "high demand" error) then success: one retry after ~1 s, same model', async () => {
    const h = await loadHandler([() => apiError(503, OVERLOADED), () => OK()]);
    const r = await h.call();
    expect(r.code).toBe(200);
    expect(h.calls).toEqual([h.mod.DEFAULT_MODEL, h.mod.DEFAULT_MODEL]);
    expect(h.slept).toEqual([1000]); // 1 s × (0.75 + 0.5 × 0.5)
    expect(r.body.model).toBe(h.mod.DEFAULT_MODEL);
    expect(r.body.attempts.map((a: any) => a.ok)).toEqual([false, true]);
  });

  // live finding (eval through the deployed app): the free-tier quota of the primary was used up, and retrying it 4×
  // (then the first fallback 4×) burned ~16 s per call before the working fallback answered.
  const QUOTA = '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details. * Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20, model: gemini-x\\nPlease retry in 41.5s.","status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.QuotaFailure","violations":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier","quotaValue":"20"}]},{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"41s"}]}}';
  it('429 quota exceeded: no same-model retry, straight to the next model, no waiting', async () => {
    const h = await loadHandler([() => apiError(429, QUOTA), () => apiError(429, QUOTA), () => OK()]);
    const r = await h.call();
    expect(r.code).toBe(200);
    expect(h.calls).toEqual(h.mod.modelList());
    expect(h.slept).toEqual([]);
    expect(r.body.model).toBe(h.mod.modelList()[2]);
    expect(r.body.attempts[0]).toMatchObject({ kind: 'quota', status: 429 });
    expect(r.body.attempts[0].message).toMatch(/^quota exceeded: GenerateRequestsPerDayPerProjectPerModel-FreeTier \(limit 20\) · retry in 4\d s/);
  });
  it('every model out of quota → 429 "quota used up" (not retryable), the quota named in the detail', async () => {
    const h = await loadHandler([() => apiError(429, QUOTA)]);
    const r = await h.call();
    expect(r.code).toBe(429);
    expect(r.body.quota).toBe(true);
    expect(r.body.retryable).toBe(false);
    expect(h.calls).toHaveLength(h.mod.modelList().length);
    expect(r.body.detail).toMatch(/quota exceeded/);
  });
  it('quotaSummary ignores errors that are not about quota', async () => {
    const h = await loadHandler([() => OK()]);
    expect(h.mod.quotaSummary(OVERLOADED)).toBeNull();
    expect(h.mod.classifyError(apiError(503, OVERLOADED)).kind).toBe('retryable');
  });

  it('final round: tools are switched off and the prompt says so; normal rounds keep AUTO (live eval q18)', async () => {
    const h = await loadHandler([() => OK()]);
    await h.call();
    expect(h.generateContent.mock.calls[0][0].config.toolConfig.functionCallingConfig.mode).toBe('AUTO');
    const out: { code?: number } = {};
    const res: any = { status(c: number) { out.code = c; return res; }, json() { return res; }, setHeader() {} };
    await h.mod.default({ method: 'POST', body: { ...body, final: true } } as any, res);
    expect(out.code).toBe(200);
    const cfg = h.generateContent.mock.calls[1][0].config;
    expect(cfg.toolConfig.functionCallingConfig.mode).toBe('NONE');
    expect(cfg.systemInstruction).toMatch(/FINAL ROUND/);
    expect(h.mod.validateRequest({ ...body, final: 'yes' })).toMatch(/final must be a boolean/);
  });

  it('429 RESOURCE_EXHAUSTED then success', async () => {
    const h = await loadHandler([() => apiError(429, '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}'), () => OK()]);
    expect((await h.call()).code).toBe(200);
    expect(h.calls).toHaveLength(2);
  });

  it('primary fails every retry (1 + 3, backoff ≈1 s, 2 s, 4 s) → the first fallback model answers', async () => {
    const h = await loadHandler([...Array(4).fill(() => apiError(503, OVERLOADED)), () => OK('from fallback')]);
    const r = await h.call();
    expect(r.code).toBe(200);
    expect(h.calls).toEqual([...Array(4).fill(h.mod.DEFAULT_MODEL), h.mod.DEFAULT_FALLBACK_MODELS[0]]);
    expect(h.slept).toEqual([1000, 2000, 4000]);
    expect(r.body.model).toBe(h.mod.DEFAULT_FALLBACK_MODELS[0]);
    expect(r.body.content.parts[0].text).toBe('from fallback');
  });

  it('GEMINI_MODEL + GEMINI_FALLBACK_MODELS (comma-separated) are honoured; "none" disables fallback', async () => {
    const h = await loadHandler([() => apiError(503, OVERLOADED), () => OK()], { GEMINI_MODEL: 'model-a', GEMINI_FALLBACK_MODELS: 'model-b, model-c' });
    expect(h.mod.modelList()).toEqual(['model-a', 'model-b', 'model-c']);
    process.env.GEMINI_FALLBACK_MODELS = 'none';
    expect(h.mod.modelList()).toEqual(['model-a']);
  });

  it('everything fails → 503 "model busy" (retryable) with the raw error only in detail', async () => {
    const h = await loadHandler([() => apiError(503, OVERLOADED)]);
    const r = await h.call();
    expect(r.code).toBe(503);
    expect(r.body).toMatchObject({ error: 'model busy', retryable: true });
    expect(r.body.detail).toMatch(/high demand/);
    expect(new Set(h.calls)).toEqual(new Set(h.mod.modelList())); // every model was tried
  });

  it('non-retryable 400 → no retry, no fallback', async () => {
    const h = await loadHandler([() => apiError(400, '{"error":{"code":400,"message":"Invalid JSON payload","status":"INVALID_ARGUMENT"}}'), () => OK()]);
    const r = await h.call();
    expect(r.code).toBe(502);
    expect(r.body).toMatchObject({ error: 'model call failed', retryable: false });
    expect(h.calls).toHaveLength(1);
    expect(h.slept).toEqual([]);
  });

  it('a model id that does not exist (404) moves straight to the next model without retrying it', async () => {
    const h = await loadHandler([() => apiError(404, 'models/gemini-x is not found for API version v1beta'), () => OK()]);
    const r = await h.call();
    expect(r.code).toBe(200);
    expect(h.calls).toEqual([h.mod.DEFAULT_MODEL, h.mod.DEFAULT_FALLBACK_MODELS[0]]);
    expect(h.slept).toEqual([]);
  });

  it('stays inside the time budget: no attempt starts after the deadline', async () => {
    const h = await loadHandler([(m: string) => { h.advance(9000); return apiError(503, OVERLOADED + m); }]);
    const r = await h.call();
    expect(r.code).toBe(503);
    expect(h.calls.length).toBeLessThanOrEqual(3); // 9 s per failed attempt against a 25 s budget
  });

  it('classifies errors', async () => {
    const { mod } = await loadHandler([() => OK()]);
    expect(mod.classifyError(apiError(503, OVERLOADED)).kind).toBe('retryable');
    expect(mod.classifyError(new Error(OVERLOADED)).kind).toBe('retryable'); // status only inside the message
    expect(mod.classifyError(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })).kind).toBe('retryable');
    expect(mod.classifyError(apiError(401, 'API key not valid')).kind).toBe('fatal');
    expect(mod.classifyError(apiError(404, 'not found')).kind).toBe('not-found');
  });
});

describe('client: friendly messages, one busy retry, model shown', () => {
  const src = JSON.parse(readFileSync(new URL('../../../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;
  const ds = buildDataset(src);
  const ws = seedWorkspace(ds, '2025-04-20');
  const ctx: ToolContext = { ds, s: snapshot(ds, '2025-04-20'), ws, asOf: '2025-04-20', datasetLabel: 'test' };
  const seq = (rs: ChatResponse[]) => { let i = 0; return async () => rs[Math.min(i++, rs.length - 1)]; };
  const busy: ChatResponse = { ok: false, status: 503, error: 'model busy', retryable: true, detail: OVERLOADED };

  it('busy → "retrying…" progress → success on the client retry; the replying model is recorded', async () => {
    const progress: string[] = [];
    const { turn } = await runTurn({ question: 'hi', history: [], ctx, transport: seq([busy, { ok: true, content: { role: 'model', parts: [{ text: 'ok' }] }, model: 'gemini-3.6-flash' }]), onProgress: m => progress.push(m), sleep: async () => {} });
    expect(progress).toEqual([BUSY_RETRYING]);
    expect(turn.answer).toBe('ok');
    expect(turn.models).toEqual(['gemini-3.6-flash']);
  });

  it('still busy after the retry → friendly message, raw JSON only in errorDetail', async () => {
    const { turn, history } = await runTurn({ question: 'hi', history: [], ctx, transport: seq([busy]), sleep: async () => {} });
    expect(turn.errorKind).toBe('busy');
    expect(turn.error).toBe(MESSAGES.busy);
    expect(turn.error).not.toMatch(/[{}]|UNAVAILABLE/);
    expect(turn.errorDetail).toMatch(/high demand/);
    expect(history).toEqual([]);
  });

  it('non-retryable failure → no client retry, friendly "could not get an answer"', async () => {
    const t = vi.fn(seq([{ ok: false, status: 502, error: 'model call failed', retryable: false, detail: 'INVALID_ARGUMENT' }]));
    const { turn } = await runTurn({ question: 'hi', history: [], ctx, transport: t, sleep: async () => {} });
    expect(t).toHaveBeenCalledTimes(1);
    expect(turn.errorKind).toBe('failed');
    expect(turn.error).toBe(MESSAGES.failed);
  });
});
