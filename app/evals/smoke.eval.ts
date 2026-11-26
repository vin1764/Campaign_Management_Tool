// Live smoke test through the deployed /api/chat: exactly 3 model calls in total (hard limit), one at a time.
// 1 lookup, 1 "data can't answer", 1 propose_task (only the proposal; nothing is confirmed or created).
// Run: cd app && EVAL_BASE_URL=https://<app> NODE_USE_ENV_PROXY=1 npx vitest run --config vitest.eval.config.ts evals/smoke.eval.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import type { SourcePack } from '../src/engine/data';
import { evalContext, scoreTurn, type EvalFile } from '../src/copilot/evals';
import { runTurn, type ChatRequest, type ChatResponse, type GContent } from '../src/copilot/loop';

const BASE = process.env.EVAL_BASE_URL?.trim().replace(/\/+$/, '');
const MAX_CALLS = 3;
const file = JSON.parse(readFileSync(new URL('../../docs/copilot-evals.json', import.meta.url), 'utf8')) as EvalFile;
const src = JSON.parse(readFileSync(new URL('../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;

it('live smoke test (3 calls)', async () => {
  if (!BASE) { console.log('EVAL_BASE_URL not set: smoke test skipped'); return; }
  let calls = 0;
  const transport = async (req: ChatRequest): Promise<ChatResponse> => {
    if (++calls > MAX_CALLS) throw new Error(`refusing call ${calls}: the smoke test is limited to ${MAX_CALLS} model calls`);
    await new Promise(r => setTimeout(r, 6000)); // one at a time, paced
    const r = await fetch(`${BASE}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) });
    const body: any = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, status: r.status, error: String(body.error ?? `HTTP ${r.status}`), detail: body.detail, retryable: body.retryable === true, quota: body.quota === true };
    return { ok: true, content: body.content as GContent, model: body.model };
  };
  const plan = [
    { id: 'q01', label: 'lookup', maxRounds: 4 },
    { id: 'q27', label: "data can't answer", maxRounds: 4 },
    { id: 'q21', label: 'propose_task (not confirmed)', maxRounds: 1 }, // stop after the model's proposal: no extra call
  ];
  const rows: string[] = [];
  for (const p of plan) {
    const c = file.cases.find(x => x.id === p.id)!;
    const ctx = evalContext(src, c, 'Original dataset');
    const before = calls;
    const { turn } = await runTurn({ question: c.question, history: [], ctx, transport, busyRetries: 0, maxRounds: p.maxRounds });
    const s = scoreTurn(c, ctx, turn);
    const checks = s.checks.filter(k => !(p.id === 'q21' && k.name === 'no error' && turn.errorKind === 'round-cap')); // the cap is deliberate here
    const pass = checks.every(k => k.pass);
    rows.push([`### ${pass ? '✅' : '❌'} ${p.id} · ${p.label} — ${c.question}`, '',
      `- model calls: ${calls - before} · pre-fetched by the app: ${turn.prefetched?.join(', ') || 'none'} · tools called by the model: ${turn.steps.filter(x => !turn.prefetched?.includes(x.name) || turn.steps.filter(y => y.name === x.name).length > 1).map(x => x.name).join(', ') || 'none'} · replied by ${[...new Set(turn.models ?? [])].join(' → ') || '—'}`,
      ...checks.map(k => `- ${k.pass ? '✓' : '✗'} ${k.name}${k.detail ? ` — ${k.detail}` : ''}`),
      ...(turn.proposals.length ? [`- proposal (not confirmed): “${turn.proposals[0].proposal.title}” → ${turn.proposals[0].proposal.owner}, due ${turn.proposals[0].proposal.deadline}`] : []),
      ...(turn.errorDetail && turn.errorKind !== 'round-cap' ? [`- error detail: ${turn.errorDetail.slice(0, 300)}`] : []),
      '', `> ${(turn.answer ?? turn.error ?? '').replace(/\n/g, '\n> ')}`, ''].join('\n'));
  }
  writeFileSync(new URL('../../docs/smoke-report.md', import.meta.url), [`# Live smoke test`, '', `Run at ${new Date().toISOString()} through ${BASE}/api/chat · ${calls} model calls in total (limit ${MAX_CALLS}).`, '', ...rows].join('\n'));
}, 5 * 60_000);
