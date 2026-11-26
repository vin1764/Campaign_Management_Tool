// Live copilot evaluation: runs docs/copilot-evals.json against the REAL model through the same server handler
// (api/chat.ts) and the same browser tool loop. Needs GEMINI_API_KEY. Writes docs/eval-report.md.
//   cd app && GEMINI_API_KEY=... npm run eval        (optional: GEMINI_MODEL, EVAL_DELAY_MS, EVAL_ONLY=q01,q10)
import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import handler, { modelName } from '../api/chat';
import type { SourcePack } from '../src/engine/data';
import { evalContext, scoreTurn, type EvalFile } from '../src/copilot/evals';
import { runTurn, type ChatRequest, type ChatResponse, type GContent } from '../src/copilot/loop';

const REPORT = new URL('../../docs/eval-report.md', import.meta.url);
const file = JSON.parse(readFileSync(new URL('../../docs/copilot-evals.json', import.meta.url), 'utf8')) as EvalFile;
const src = JSON.parse(readFileSync(new URL('../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;

/** In-process transport: call the serverless handler directly (same validation, prompt and model call). */
async function transport(req: ChatRequest): Promise<ChatResponse> {
  const out: { code?: number; body?: any } = {};
  const res: any = { status(c: number) { out.code = c; return res; }, json(b: unknown) { out.body = b; return res; }, setHeader() {} };
  await handler({ method: 'POST', body: req } as any, res);
  return out.code === 200 ? { ok: true, content: out.body.content } : { ok: false, status: out.code ?? 0, error: out.body?.error ?? 'error', detail: out.body?.detail };
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

it('live copilot evaluation', async () => {
  if (!process.env.GEMINI_API_KEY) {
    writeFileSync(REPORT, `# Copilot eval report\n\nNot run: GEMINI_API_KEY is not set. Run \`cd app && GEMINI_API_KEY=... npm run eval\`.\n`);
    console.log('GEMINI_API_KEY not set — wrote a "not run" report.');
    return;
  }
  const only = process.env.EVAL_ONLY?.split(',').map(s => s.trim());
  const delay = Number(process.env.EVAL_DELAY_MS ?? 4000);
  const histories = new Map<string, GContent[]>();
  const rows: string[] = [];
  let pass = 0, total = 0;
  for (const c of file.cases) {
    if (only && !only.includes(c.id) && !only.includes(c.follow_up_of ?? '')) continue;
    const ctx = evalContext(src, c, 'Original dataset');
    const { turn, history } = await runTurn({ question: c.question, history: c.follow_up_of ? histories.get(c.follow_up_of) ?? [] : [], ctx, transport });
    histories.set(c.id, history);
    const score = scoreTurn(c, ctx, turn);
    total++; if (score.pass) pass++;
    rows.push(`### ${score.pass ? '✅' : '❌'} ${c.id} · ${c.category} — ${c.question}\n\n- as of ${ctx.asOf}${c.edits ? ` · edits: ${JSON.stringify(c.edits)}` : ''}${c.follow_up_of ? ` · follow-up of ${c.follow_up_of}` : ''}\n- tools: ${turn.steps.map(s => `${s.name}${s.ok ? '' : ' (error)'}`).join(', ') || 'none'} · rounds ${turn.rounds}\n${score.checks.map(k => `- ${k.pass ? '✓' : '✗'} ${k.name}${k.detail ? ` — ${k.detail}` : ''}`).join('\n')}\n\n> ${(turn.answer ?? turn.error ?? '').replace(/\n/g, '\n> ')}\n`);
    console.log(`${score.pass ? 'PASS' : 'FAIL'} ${c.id}`);
    await sleep(delay);
  }
  writeFileSync(REPORT, `# Copilot eval report\n\nModel: \`${modelName()}\` · run at ${new Date().toISOString()} · dataset: original\n\n**${pass} / ${total} passed.** A case passes when every check passes: expected tool used, expected engine values stated, grounding check clean, and (where relevant) the data gap admitted or the task only proposed.\n\n${rows.join('\n')}`);
}, 30 * 60 * 1000);
