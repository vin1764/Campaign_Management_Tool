// FINAL live smoke test through the deployed /api/chat: at most 5 model calls in total (hard limit), one at a time.
// 1 plain lookup · 1 section-Ask question (About chip) · 1 "why" · 1 help question · 1 the data can't answer.
// Appends to docs/smoke-report.md. Run: cd app && EVAL_BASE_URL=https://<app> NODE_USE_ENV_PROXY=1 npx vitest run --config vitest.eval.config.ts evals/final-smoke.eval.ts
import { appendFileSync, readFileSync } from 'node:fs';
import { it } from 'vitest';
import type { SourcePack } from '../src/engine/data';
import { evalContext, helpChecks, scoreTurn, type EvalFile } from '../src/copilot/evals';
import { runTurn, type ChatRequest, type ChatResponse, type GContent } from '../src/copilot/loop';
import { aboutLabel, type About } from '../src/copilot/sections';

const BASE = process.env.EVAL_BASE_URL?.trim().replace(/\/+$/, '');
const MAX_CALLS = 5;
const file = JSON.parse(readFileSync(new URL('../../docs/copilot-evals.json', import.meta.url), 'utf8')) as EvalFile;
const src = JSON.parse(readFileSync(new URL('../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;

it('final live smoke test (≤ 5 calls)', async () => {
  if (!BASE) { console.log('EVAL_BASE_URL not set: smoke test skipped'); return; }
  let calls = 0;
  const transport = async (req: ChatRequest): Promise<ChatResponse> => {
    if (calls >= MAX_CALLS) return { ok: false, status: 599, error: `not sent: the smoke test is limited to ${MAX_CALLS} model calls` };
    calls++;
    await new Promise(r => setTimeout(r, 6000)); // one at a time, paced
    const r = await fetch(`${BASE}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) });
    const body: any = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, status: r.status, error: String(body.error ?? `HTTP ${r.status}`), detail: body.detail, retryable: body.retryable === true, quota: body.quota === true };
    return { ok: true, content: body.content as GContent, model: body.model };
  };
  const base = file.cases.find(x => x.id === 'q01')!;
  const ctx = evalContext(src, base, 'Original dataset');
  const paid = ctx.s.campaigns.find(c => c.campaign_name === 'Paid Social') ?? ctx.s.campaigns[0];
  const about: About = { section: 'channels-table', entities: [{ kind: 'campaign', id: paid.campaign_id, label: paid.campaign_name }], asOf: ctx.asOf };
  const plan: { label: string; question: string; caseId?: string; about?: About; help?: boolean }[] = [
    { label: 'plain lookup', question: base.question, caseId: 'q01' },
    { label: 'section-Ask (About chip)', question: `How is ${paid.campaign_name} doing on cost and turn-up?`, about },
    { label: '"why" question', question: file.cases.find(x => x.id === 'q15')!.question, caseId: 'q15' },
    { label: 'help question', question: 'What can you do?', help: true },
    { label: "data can't answer", question: file.cases.find(x => x.id === 'q27')!.question, caseId: 'q27' },
  ];
  const rows: string[] = [];
  for (const p of plan) {
    const before = calls;
    const c = p.caseId ? file.cases.find(x => x.id === p.caseId)! : null;
    const tctx = c ? evalContext(src, c, 'Original dataset') : ctx;
    const { turn } = await runTurn({ question: p.question, history: [], ctx: tctx, transport, busyRetries: 0, maxRounds: 2, about: p.about });
    const checks = c ? scoreTurn(c, tctx, turn).checks : p.help ? [{ name: 'no error', pass: !turn.error, detail: turn.error ?? '' }, ...(turn.answer ? helpChecks(turn.answer) : [])]
      : [{ name: 'no error', pass: !turn.error, detail: turn.error ?? '' }, { name: 'section tools pre-fetched', pass: !!turn.prefetched?.includes('get_campaigns'), detail: turn.prefetched?.join(', ') ?? '' },
        { name: 'numbers checked against tool results', pass: !!turn.grounding?.grounded, detail: turn.grounding ? `${turn.grounding.checked} checked, ${turn.grounding.missing.length} unmatched` : '' }];
    const pass = checks.every(k => k.pass);
    rows.push([`### ${pass ? '✅' : '❌'} ${p.label} — ${p.question}`, '',
      ...(p.about ? [`- About chip: ${aboutLabel(p.about)} (section id, entity id and as-of sent with the question)`] : []),
      `- model calls: ${calls - before} · pre-fetched by the app: ${turn.prefetched?.join(', ') || 'none'} · replied by ${[...new Set(turn.models ?? [])].join(' → ') || '—'}`,
      ...checks.map(k => `- ${k.pass ? '✓' : '✗'} ${k.name}${k.detail ? ` — ${k.detail}` : ''}`),
      ...(turn.errorDetail ? [`- error detail: ${turn.errorDetail.slice(0, 300)}`] : []),
      '', `> ${(turn.answer ?? turn.error ?? '').replace(/\n/g, '\n> ')}`, ''].join('\n'));
  }
  appendFileSync(new URL('../../docs/smoke-report.md', import.meta.url), ['', '', `## Final smoke test (after the UI and feature blocks)`, '',
    `Run at ${new Date().toISOString()} through ${BASE}/api/chat · ${calls} model calls in total (limit ${MAX_CALLS}).`, '', ...rows].join('\n'));
  console.log(`calls: ${calls}`);
}, 8 * 60_000);
