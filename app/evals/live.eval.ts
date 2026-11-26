// Live copilot evaluation: runs docs/copilot-evals.json against the REAL model with the same tool loop as the browser.
// Writes docs/eval-report.md.
//
// Two ways to reach the model:
//   EVAL_BASE_URL=https://<your-app>.vercel.app npm run eval
//       → each model call is POSTed to <EVAL_BASE_URL>/api/chat (the deployed function holds the key);
//         tools run HERE against the engine, exactly as in the browser. No Gemini key on this machine.
//   GEMINI_API_KEY=... npm run eval
//       → calls the serverless handler in-process (needs the key locally).
// Pacing for the free tier: one case at a time, ≥ EVAL_MIN_GAP_MS (default 6000) between model calls.
// A busy / rate-limited case is NOT a failure: it is marked "skipped: model busy", the runner waits for the retry delay
// the error gives (if any), and the case is retried once at the end. Optional: EVAL_ONLY=q01,q10.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import type { SourcePack } from '../src/engine/data';
import { evalContext, retryDelayMs, scoreTurn, type EvalCase, type EvalFile, type EvalScore } from '../src/copilot/evals';
import { runTurn, type ChatRequest, type ChatResponse, type GContent, type Turn } from '../src/copilot/loop';

const REPORT = process.env.EVAL_REPORT ? new URL(`file://${process.env.EVAL_REPORT}`) : new URL('../../docs/eval-report.md', import.meta.url);
const file = JSON.parse(readFileSync(new URL('../../docs/copilot-evals.json', import.meta.url), 'utf8')) as EvalFile;
const src = JSON.parse(readFileSync(new URL('../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;
const BASE = process.env.EVAL_BASE_URL?.trim().replace(/\/+$/, '');
const MIN_GAP = Number(process.env.EVAL_MIN_GAP_MS ?? 6000);
const MAX_WAIT = Number(process.env.EVAL_MAX_RETRY_WAIT_MS ?? 120_000);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

let lastCall = 0;
async function paced<T>(fn: () => Promise<T>): Promise<T> {
  const wait = lastCall + MIN_GAP - Date.now();
  if (wait > 0) await sleep(wait);
  try { return await fn(); } finally { lastCall = Date.now(); }
}

/** Remote transport: the deployed /api/chat. */
const remote = async (req: ChatRequest): Promise<ChatResponse> => paced(async () => {
  const r = await fetch(`${BASE}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) });
  let body: any = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  // the server's per-attempt log (model, status) goes into the detail so the report shows WHY a call failed
  const tried = Array.isArray(body.attempts) ? ` [attempts: ${body.attempts.map((a: any) => `${a.model}#${a.attempt}=${a.status ?? a.kind}`).join(', ')}]` : '';
  if (!r.ok) return { ok: false, status: r.status, error: String(body.error ?? `HTTP ${r.status}`), detail: (body.detail ? String(body.detail).slice(0, 300) : r.headers.get('x-vercel-error') ?? '') + tried || undefined, retryable: body.retryable === true || r.status === 429 || r.status === 503 };
  return { ok: true, content: body.content as GContent, model: body.model as string | undefined };
});

/** In-process transport: the serverless handler with a local key. */
async function local(req: ChatRequest): Promise<ChatResponse> {
  const { default: handler } = await import('../api/chat');
  return paced(async () => {
    const out: { code?: number; body?: any } = {};
    const res: any = { status(c: number) { out.code = c; return res; }, json(b: unknown) { out.body = b; return res; }, setHeader() {} };
    await handler({ method: 'POST', body: req } as any, res);
    return out.code === 200 ? { ok: true, content: out.body.content, model: out.body.model } : { ok: false, status: out.code ?? 0, error: out.body?.error ?? 'error', detail: out.body?.detail, retryable: out.body?.retryable === true };
  });
}

interface Row { c: EvalCase; asOf: string; turn: Turn; score: EvalScore | null; skipped: boolean; attempt: number }

it('live copilot evaluation', async () => {
  if (!BASE && !process.env.GEMINI_API_KEY) {
    writeFileSync(REPORT, `# Copilot eval report\n\nNot run: set EVAL_BASE_URL (the deployed app) or GEMINI_API_KEY.\n`);
    console.log('Neither EVAL_BASE_URL nor GEMINI_API_KEY set — wrote a "not run" report.');
    return;
  }
  const transport = BASE ? remote : local;
  let primary = '?', fallbacks: string[] = [];
  if (BASE) {
    const r = await fetch(`${BASE}/api/chat`);
    const b: any = await r.json().catch(() => ({}));
    if (!r.ok || !b.configured) throw new Error(`${BASE}/api/chat is not configured or not reachable (HTTP ${r.status}).`);
    primary = b.model; fallbacks = b.fallbacks ?? [];
  } else {
    const { modelList } = await import('../api/chat');
    [primary, ...fallbacks] = modelList();
  }
  const only = process.env.EVAL_ONLY?.split(',').map(s => s.trim());
  const cases = file.cases.filter(c => !only || only.includes(c.id) || (c.follow_up_of && only.includes(c.follow_up_of)));
  const histories = new Map<string, GContent[]>();
  const rows = new Map<string, Row>();

  // vitest prints console output only when the (single, long) test ends; EVAL_PROGRESS=<file> streams one line per case
  const progress = (line: string) => { console.log(line); if (process.env.EVAL_PROGRESS) appendFileSync(process.env.EVAL_PROGRESS, `${new Date().toISOString()} ${line}\n`); };
  const runCase = async (c: EvalCase, attempt: number): Promise<Row> => {
    const ctx = evalContext(src, c, 'Original dataset');
    const { turn, history } = await runTurn({ question: c.question, history: c.follow_up_of ? histories.get(c.follow_up_of) ?? [] : [], ctx, transport, busyRetries: 0 });
    if (turn.errorKind === 'busy') {
      const wait = Math.min(retryDelayMs(turn.errorDetail) ?? MIN_GAP * 5, MAX_WAIT);
      progress(`SKIP ${c.id} (model busy) — waiting ${Math.round(wait / 1000)} s`);
      await sleep(wait);
      return { c, asOf: ctx.asOf, turn, score: null, skipped: true, attempt };
    }
    histories.set(c.id, history);
    const score = scoreTurn(c, ctx, turn);
    progress(`${score.pass ? 'PASS' : 'FAIL'} ${c.id} [${(turn.models ?? []).join(' → ') || 'no model'}]`);
    return { c, asOf: ctx.asOf, turn, score, skipped: false, attempt };
  };

  for (const c of cases) rows.set(c.id, await runCase(c, 1));
  for (const c of cases) if (rows.get(c.id)!.skipped) rows.set(c.id, await runCase(c, 2)); // one retry at the end

  const all = [...rows.values()];
  const scored = all.filter(r => !r.skipped);
  const passed = scored.filter(r => r.score!.pass).length;
  const modelOf = (t: Turn) => [...new Set(t.models ?? [])];
  const byModel = new Map<string, number>();
  for (const r of scored) for (const m of modelOf(r.turn)) byModel.set(m, (byModel.get(m) ?? 0) + 1);
  const fellBack = scored.filter(r => modelOf(r.turn).some(m => m !== primary)).map(r => r.c.id);
  const lines = all.map(r => {
    const t = r.turn, s = r.score;
    const head = r.skipped ? `### ⏸ ${r.c.id} · ${r.c.category} — skipped: model busy (after the end-of-run retry)` : `### ${s!.pass ? '✅' : '❌'} ${r.c.id} · ${r.c.category} — ${r.c.question}${r.attempt === 2 ? ' (passed on the end-of-run retry)' : ''}`;
    return `${head}\n\n- as of ${r.asOf}${r.c.edits ? ` · edits: ${JSON.stringify(r.c.edits)}` : ''}${r.c.follow_up_of ? ` · follow-up of ${r.c.follow_up_of}` : ''}\n`
      + `- model: ${modelOf(t).join(' → ') || 'none'}${modelOf(t).some(m => m !== primary) ? ' **(fallback)**' : ''} · tools: ${t.steps.map(x => `${x.name}${x.ok ? '' : ' (error)'}`).join(', ') || 'none'} · rounds ${t.rounds}\n`
      + (s ? s.checks.map(k => `- ${k.pass ? '✓' : '✗'} ${k.name}${k.detail ? ` — ${k.detail}` : ''}`).join('\n') + '\n' : '')
      + (t.errorDetail || !s ? `- error detail: ${(t.errorDetail ?? t.error ?? '').replace(/\s+/g, ' ').slice(0, 600)}\n` : '')
      + `\n> ${(t.answer ?? t.error ?? '').replace(/\n/g, '\n> ')}\n`;
  });
  writeFileSync(REPORT, [
    '# Copilot eval report', '',
    `Run at ${new Date().toISOString()} · via ${BASE ? `the deployed app (${BASE}/api/chat)` : 'the in-process handler'} · dataset: original · pacing ≥ ${MIN_GAP / 1000} s between model calls`, '',
    `Primary model: \`${primary}\` · fallbacks: ${fallbacks.map(f => `\`${f}\``).join(', ') || 'none'}`, '',
    `**${passed} / ${scored.length} passed** (${all.length - scored.length} skipped because the model stayed busy). A case passes when every check passes: expected tool used, expected engine values stated, grounding check clean, and where relevant the data gap admitted or the task only proposed.`, '',
    `Answers by model: ${[...byModel.entries()].map(([m, n]) => `\`${m}\` ${n}`).join(' · ') || 'none'}${fellBack.length ? ` · fallback used in: ${fellBack.join(', ')}` : ' · fallback never used'}`, '',
    '| case | category | result | model |', '|---|---|---|---|',
    ...all.map(r => `| ${r.c.id} | ${r.c.category} | ${r.skipped ? 'skipped: model busy' : r.score!.pass ? 'pass' : 'FAIL'} | ${modelOf(r.turn).join(' → ') || '—'} |`), '',
    ...lines,
  ].join('\n'));
  console.log(`\n${passed}/${scored.length} passed, ${all.length - scored.length} skipped (model busy). Report: docs/eval-report.md`);
}, 3 * 60 * 60 * 1000);
