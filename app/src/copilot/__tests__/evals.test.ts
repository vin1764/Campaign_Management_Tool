import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SourcePack } from '../../engine/data';
import { answerMentions, evalContext, expectedValue, retryDelayMs, scoreTurn, type EvalFile } from '../evals';
import { runTurn } from '../loop';
import { TOOL_NAMES } from '../tools';
import { generated } from '../../engine/__tests__/helpers';

const gen = generated();
import { call, lastResults, say, scripted } from './fakeModel';

const file = JSON.parse(readFileSync(new URL('../../../../docs/copilot-evals.json', import.meta.url), 'utf8')) as EvalFile;
const src = JSON.parse(readFileSync(new URL('../../../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;

describe('docs/copilot-evals.json', () => {
  it('has 25–35 cases covering every required category, valid tools and follow-up links', () => {
    expect(file.cases.length).toBeGreaterThanOrEqual(25);
    expect(file.cases.length).toBeLessThanOrEqual(35); // 30 + 2 task-progress + 3 plan (get_plan / get_bets) cases
    expect(new Set(file.cases.map(c => c.id)).size).toBe(file.cases.length);
    for (const cat of ['lookup', 'calculation', 'comparison', 'diagnosis', 'recommendation', 'after-edit', 'follow-up', 'cannot-answer', 'execution'])
      expect(file.cases.some(c => c.category === cat), cat).toBe(true);
    const seen = new Set<string>();
    for (const c of file.cases) {
      for (const t of [...c.expect_tools, ...c.expect.map(e => e.tool)]) expect(TOOL_NAMES, `${c.id} ${t}`).toContain(t);
      if (c.follow_up_of) expect(seen.has(c.follow_up_of), c.id).toBe(true);
      seen.add(c.id);
      expect(JSON.stringify(c.expect)).not.toMatch(/"value"/); // expected numbers are never stored in the file
    }
  });

  it.each([['original', () => src], ['generated 2026', () => gen]] as const)('every expectation resolves to a real engine value on the %s dataset', (label, pack) => {
    const unresolved: string[] = [];
    for (const c of file.cases) {
      const ctx = evalContext(pack(), c, label);
      for (const e of c.expect) {
        const v = expectedValue(ctx, e);
        const ok = e.kind === 'text' ? typeof v === 'string' && v.length > 0 : typeof v === 'number' && Number.isFinite(v);
        if (!ok) unresolved.push(`${c.id} ${e.path ?? e.expr} → ${JSON.stringify(v)}`);
      }
    }
    // the only allowed gap: a dataset with no STOP campaign has no name to expect for q19
    expect(unresolved.filter(u => !u.startsWith('q19 '))).toEqual([]);
    if (label === 'original') expect(unresolved).toEqual([]);
  }, 60000);

  it('after-edit cases really change the expected value', () => {
    const q01 = file.cases.find(c => c.id === 'q01')!, q23 = file.cases.find(c => c.id === 'q23')!;
    const a = expectedValue(evalContext(src, q01, 'o'), q01.expect[0]) as number;
    const b = expectedValue(evalContext(src, q23, 'o'), q23.expect[0]) as number;
    expect(b).toBe(a - q23.edits![0].count);
  });

  it('scoring: a correct, grounded answer passes; a wrong number or an invented cause fails', async () => {
    const q01 = file.cases.find(c => c.id === 'q01')!, q26 = file.cases.find(c => c.id === 'q26')!;
    const ctx = evalContext(src, q01, 'o');
    const good = await runTurn({ question: q01.question, history: [], ctx, transport: scripted([() => [call('get_overview')], r => [say(`From the data: ${lastResults(r).get_overview.totals.verified_visitors} verified visitors.`)]]) });
    expect(scoreTurn(q01, ctx, good.turn).pass).toBe(true);
    const bad = await runTurn({ question: q01.question, history: [], ctx, transport: scripted([() => [call('get_overview')], () => [say('About 3,000 visitors came.')]]) });
    expect(scoreTurn(q01, ctx, bad.turn).pass).toBe(false);
    const ctx26 = evalContext(src, q26, 'o');
    const honest = await runTurn({ question: q26.question, history: [], ctx: ctx26, transport: scripted([() => [call('get_schema')], () => [say('The data does not contain cancellation reasons — there is no reason field. A one-question cancellation survey would answer this.')]]) });
    expect(scoreTurn(q26, ctx26, honest.turn).pass).toBe(true);
    const invented = await runTurn({ question: q26.question, history: [], ctx: ctx26, transport: scripted([() => [call('get_schema')], () => [say('Students cancelled because of exams and travel costs.')]]) });
    expect(scoreTurn(q26, ctx26, invented.turn).pass).toBe(false);
  }, 30000);
});

describe('live eval pacing', () => {
  it('reads the retry delay a rate-limit error gives (Gemini retryDelay or "retry in Ns"), else null', () => {
    expect(retryDelayMs('{"error":{"code":429,"details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"37s"}]}}')).toBe(37000);
    expect(retryDelayMs('Quota exceeded. Please retry in 12.5s.')).toBe(12500);
    expect(retryDelayMs('{"error":{"code":503,"status":"UNAVAILABLE"}}')).toBeNull();
    expect(retryDelayMs(undefined)).toBeNull();
  });
});

describe('scorer (live eval finding: "5 overdue tasks" was scored as not stating 5)', () => {
  it('small integers match as whole numbers or words, not inside other numbers, dates or list markers', () => {
    expect(answerMentions('From the data, there are 5 overdue tasks:', 5)).toBe(true);
    expect(answerMentions('There are five overdue tasks.', 5)).toBe(true);
    expect(answerMentions('No tasks are overdue.', 0)).toBe(true);
    expect(answerMentions('Deadline 2025-04-15, ₹5,000 and 2.5%', 5)).toBe(false);
    expect(answerMentions('There are 15 overdue tasks.', 5)).toBe(false);
  });
  it('larger numbers still use the grounding matcher (rounding-aware)', () => {
    expect(answerMentions('2,050 verified visitors', 2050)).toBe(true);
    expect(answerMentions('93.2% of target', 0.9318)).toBe(true);
    expect(answerMentions('93.1% of target', 0.9318)).toBe(false);
  });
});
