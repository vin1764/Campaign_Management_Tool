// M4: protect the free AI quota — per-browser limit, answer cache, pre-fetch router (fewer model calls), 4-round cap,
// and a plain message when every model's quota is used up. Offline, scripted models only.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SourcePack } from '../../engine/data';
import { cacheClear, cacheGet, cacheKey, cachePut, fromCache, rateCheck, rateMessage, rateRecord, RATE_LIMIT, type KV } from '../guard';
import { evalContext, type EvalFile } from '../evals';
import { MAX_ROUNDS, MESSAGES, runTurn, type ChatRequest, type GContent, type Transport, type Turn } from '../loop';
import { PREFETCH_HEADER, routeQuestion } from '../router';

const file = JSON.parse(readFileSync(new URL('../../../../docs/copilot-evals.json', import.meta.url), 'utf8')) as EvalFile;
const src = JSON.parse(readFileSync(new URL('../../../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;
const memKV = (): KV => { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) }; };
const ctx = evalContext(src, file.cases[0], 'Original dataset');

describe('per-browser question limit', () => {
  it(`${RATE_LIMIT.max} questions per ${RATE_LIMIT.windowMs / 60000} minutes, then "wait N s"`, () => {
    const kv = memKV(); const t0 = 1_000_000;
    for (let i = 0; i < RATE_LIMIT.max; i++) { expect(rateCheck(kv, t0 + i * 1000).ok).toBe(true); rateRecord(kv, t0 + i * 1000); }
    const r = rateCheck(kv, t0 + 10_000);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.waitS).toBe(Math.ceil((t0 + RATE_LIMIT.windowMs - (t0 + 10_000)) / 1000));
      expect(rateMessage(r.waitS)).toMatch(/To save the free AI quota for everyone, wait \d+ s/);
    }
    expect(rateCheck(kv, t0 + RATE_LIMIT.windowMs + 1).ok).toBe(true); // the oldest question left the window
  });
});

describe('answer cache', () => {
  const turn = (over: Partial<Turn> = {}): Turn => ({ id: 'Q1', at: '', question: 'How many verified visitors did we get?', asOf: '2025-04-20', dataset: 'Original dataset', answer: 'From the data: 2,050.', steps: [], proposals: [], grounding: null, error: null, rounds: 2, models: ['m'], ...over });
  const k = (over: Record<string, unknown> = {}) => cacheKey({ question: 'How many verified visitors did we get?', dataset: 'original', edits: [], asOf: '2025-04-20', assumptions: { a: 1 }, previous: null, ...over } as Parameters<typeof cacheKey>[0]);
  it('the same question (case, spaces, "?" ignored) + same data, edits, date, assumptions and context → the stored answer', () => {
    const kv = memKV();
    cachePut(kv, k(), 'original', turn());
    expect(cacheGet(kv, k({ question: '  how many VERIFIED visitors did we get  ' }))?.answer).toBe('From the data: 2,050.');
    for (const other of [{ dataset: 'upload:x' }, { edits: [{ id: 'E1' }] }, { asOf: '2025-04-19' }, { assumptions: { a: 2 } }])
      expect(cacheGet(kv, k(other)), JSON.stringify(other)).toBeNull();
    // a stand-alone question does not depend on the previous answer; a follow-up does
    expect(cacheGet(kv, k({ previous: { question: 'Q', answer: 'A' } }))).not.toBeNull();
    const f = (prev: { question: string; answer: string }) => k({ question: 'What should its owner do this week?', previous: prev });
    cachePut(kv, f({ question: 'Q', answer: 'A' }), 'original', turn({ question: 'What should its owner do this week?' }));
    expect(cacheGet(kv, f({ question: 'Q', answer: 'A' }))).not.toBeNull();
    expect(cacheGet(kv, f({ question: 'Q', answer: 'B' }))).toBeNull();
  });
  it('errors and task proposals are never cached; a data change clears that dataset only', () => {
    const kv = memKV();
    cachePut(kv, k(), 'original', turn({ answer: null, error: 'busy' }));
    cachePut(kv, k({ question: 'propose' }), 'original', turn({ proposals: [{ id: 'P', state: 'pending', proposal: {} as never }] }));
    expect(cacheGet(kv, k())).toBeNull();
    expect(cacheGet(kv, k({ question: 'propose' }))).toBeNull();
    cachePut(kv, k(), 'original', turn()); cachePut(kv, k({ dataset: 'upload:x' }), 'upload:x', turn());
    cacheClear(kv, 'original');
    expect(cacheGet(kv, k())).toBeNull();
    expect(cacheGet(kv, k({ dataset: 'upload:x' }))).not.toBeNull();
  });
  it('a cached answer becomes a new turn marked cached, and the history gets the question + answer as text', () => {
    const h: GContent[] = [];
    const c = fromCache(turn(), h, 'Q2');
    expect(c.turn).toMatchObject({ id: 'Q2', cached: true, rounds: 0, answer: 'From the data: 2,050.' });
    expect(c.history.map(x => x.role)).toEqual(['user', 'model']);
  });
});

describe('pre-fetch router', () => {
  it('routes common questions to the obvious tools (at most 3)', () => {
    expect(routeQuestion('How many verified visitors did we get?')).toEqual(['get_overview']);
    expect(routeQuestion('Which campaign has the lowest show-up rate?')).toContain('get_campaigns');
    expect(routeQuestion('What happened to people who were on the waitlist?')).toContain('get_leaks');
    expect(routeQuestion('Which tasks are overdue right now?')).toEqual(['list_tasks']);
    expect(routeQuestion('What was the ticket price?')).toContain('get_schema');
    for (const c of file.cases) expect(routeQuestion(c.question).length).toBeLessThanOrEqual(3);
  });
  it('pre-fetched results count as tool results (grounding, show working) and are not kept in the saved history', async () => {
    const seen: ChatRequest[] = [];
    const t: Transport = async req => { seen.push(req); return { ok: true, content: { role: 'model', parts: [{ text: `From the data: ${ctx.s.totals.visitors.toLocaleString('en-IN')} verified visitors.` }] }, model: 'm' }; };
    const { turn, history } = await runTurn({ question: 'How many verified visitors did we get?', history: [], ctx, transport: t });
    expect(seen).toHaveLength(1); // answered in ONE model call
    expect(seen[0].contents[0].parts[0].text).toContain(PREFETCH_HEADER);
    expect(turn.prefetched).toEqual(['get_overview']);
    expect(turn.steps.map(s => s.name)).toEqual(['get_overview']);
    expect(turn.grounding?.grounded).toBe(true);
    expect(history[0].parts[0].text).toBe('How many verified visitors did we get?');
  });
});

describe('fewer model calls per question (scripted model over the 30 eval questions)', () => {
  /** A model that needs certain tools: it calls each one it does not have yet, one per round (like the live model did), then answers. */
  const needy = (needed: string[]) => {
    let calls = 0;
    const t: Transport = async req => {
      calls++;
      const lastQ = req.contents.map((c, i) => ({ c, i })).filter(x => x.c.role === 'user' && x.c.parts.some(p => typeof p.text === 'string')).at(-1)!.i;
      const have = new Set<string>();
      const text = req.contents[lastQ].parts[0].text ?? '';
      if (text.includes(PREFETCH_HEADER)) for (const m of text.split(PREFETCH_HEADER)[1].matchAll(/^(\w+): /gm)) have.add(m[1]);
      for (const c of req.contents.slice(lastQ + 1)) for (const p of c.parts) if (p.functionResponse) have.add(p.functionResponse.name);
      const missing = needed.filter(n => !have.has(n));
      if (missing.length && !req.final) return { ok: true, content: { role: 'model', parts: [{ functionCall: { name: missing[0], args: {} } }] } };
      return { ok: true, content: { role: 'model', parts: [{ text: 'answer' }] } };
    };
    return { t, calls: () => calls };
  };
  it('average model calls per question drop with the router and the 4-round cap', async () => {
    const run = async (opts: { prefetch: boolean; maxRounds: number }) => {
      const counts: number[] = [];
      for (const c of file.cases) {
        const needed = [...new Set([c.expect_tools[0], ...c.expect.map(e => e.tool), ...(c.expect_proposal ? ['propose_task'] : [])].filter(Boolean))] as string[];
        const m = needy(needed);
        await runTurn({ question: c.question, history: [], ctx: evalContext(src, c, 'Original dataset'), transport: m.t, busyRetries: 0, ...opts });
        counts.push(m.calls());
      }
      return counts.reduce((a, b) => a + b, 0) / counts.length;
    };
    const before = await run({ prefetch: false, maxRounds: 6 });
    const after = await run({ prefetch: true, maxRounds: MAX_ROUNDS });
    console.log(`model calls per question (scripted, 30 eval questions): before ${before.toFixed(2)} → after ${after.toFixed(2)}`);
    expect(MAX_ROUNDS).toBe(4);
    expect(after).toBeLessThan(before);
    expect(after).toBeLessThanOrEqual(1.5);
  });
});

describe('every model out of quota', () => {
  it('the panel says the free quota is used up, points to the dashboard and docs/DEMO.md, and does not retry', async () => {
    let n = 0;
    const t: Transport = async () => { n++; return { ok: false, status: 429, error: 'free AI quota used up', quota: true, retryable: false, detail: 'quota exceeded: GenerateRequestsPerDayPerProjectPerModel-FreeTier (limit 20)' }; };
    const { turn } = await runTurn({ question: 'How many verified visitors did we get?', history: [], ctx, transport: t, sleep: async () => {} });
    expect(n).toBe(1);
    expect(turn.errorKind).toBe('quota');
    expect(turn.error).toBe(MESSAGES.quota);
    expect(turn.error).toMatch(/free AI quota is used up/);
    expect(turn.error).toMatch(/Overview .*Channels .*Diagnose/);
    expect(turn.error).toMatch(/docs\/DEMO\.md/);
  });
});
