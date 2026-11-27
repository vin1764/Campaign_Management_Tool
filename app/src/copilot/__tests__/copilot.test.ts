import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buildDataset, type Dataset, type Edit, type SourcePack } from '../../engine/data';
import { deleteCheckinEdit, endOfDayIST, statusEdit } from '../../engine/edits';
import { snapshot } from '../../engine/metrics';
import { seedWorkspace, type Workspace } from '../../engine/workspace';
import { checkGrounding } from '../grounding';
import { MAX_ROUNDS, runTurn, trimHistory, type GContent } from '../loop';
import { acceptProposal, declineProposal, EMPTY_CONVERSATION, withTurn } from '../session';
import { starterQuestions } from '../starters';
import { executeTool, TOOL_NAMES, toolDeclarations, type ToolContext } from '../tools';
import { ALLOWED_TOOLS, SYSTEM_PROMPT, validateRequest } from '../../../api/chat';
import { generated } from '../../engine/__tests__/helpers';
import { call, lastResults, say, scripted } from './fakeModel';

const src = JSON.parse(readFileSync(new URL('../../../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;
const exp26 = JSON.parse(readFileSync(new URL('../../engine/__tests__/fixtures/generated-2026.expected.json', import.meta.url), 'utf8'));
const END25 = '2025-04-20', END26 = Object.keys(exp26.as_of).sort().at(-1)!, PRE26 = Object.keys(exp26.as_of).sort()[1];
const ds25 = buildDataset(src), ds26 = buildDataset(generated());

function ctxFor(ds: Dataset, asOf: string, ws: Workspace = seedWorkspace(ds, asOf), label = 'test'): ToolContext {
  return { ds, s: snapshot(ds, asOf, ws.assumptions), ws, asOf, datasetLabel: label };
}
const run = (ctx: ToolContext, name: string, args: Record<string, unknown> = {}) => executeTool(ctx, name, args);

describe.each([['2025', ds25, END25], ['2026 generated', ds26, END26]] as const)('tools on %s', (_n, ds, end) => {
  const ctx = ctxFor(ds, end);
  it('get_overview equals the engine snapshot', () => {
    const r: any = run(ctx, 'get_overview').result;
    expect(r.totals.verified_visitors).toBe(ctx.s.totals.visitors);
    expect(r.totals.registrations).toBe(ctx.s.totals.registered);
    expect(r.nested_funnel).toEqual(ctx.s.totals.funnel);
    expect(r.side_buckets).toEqual(ctx.s.totals.side);
    expect(r.as_of).toBe(end);
    expect(r.projection.basis).toBe('actual');
  });
  it('diagnose gives people lost per step; get_campaigns gives the denominators behind every share (live eval q12/q16)', () => {
    const d: any = run(ctx, 'diagnose').result;
    const F = ctx.s.totals.funnel;
    expect(d.bottleneck[0].people_lost).toBe(F.identified - F.registered);
    for (const b of d.bottleneck) expect(b.people_lost).toBeGreaterThanOrEqual(0);
    const c: any = run(ctx, 'get_campaigns').result;
    const den = c.share_denominators;
    expect(den.total_net_spend_inr).toBe(ctx.s.totals.spend);
    for (const x of c.campaigns) {
      if (x.visitor_share != null) expect(x.visitor_share).toBeCloseTo(x.verified_visitors / den.campaign_attributed_verified_visitors, 3);
      if (x.spend_share != null) expect(x.spend_share).toBeCloseTo(x.net_spend_inr / den.total_net_spend_inr, 3);
    }
  });
  it('get_campaigns compares each campaign with the decision benchmark as data (live eval q11)', () => {
    const r: any = run(ctx, 'get_campaigns').result;
    const bench = r.benchmark_for_decisions_campaign_visitors_only_inr;
    for (const c of r.campaigns) {
      const own = ctx.s.phase === 'pre-event' ? c.cost_per_registration_inr : c.cost_per_verified_visitor_inr;
      if (own == null || bench == null) { expect(c.cost_vs_benchmark).toBeNull(); continue; }
      expect(Math.abs(c.cost_vs_benchmark.difference_inr - Math.abs(own - bench))).toBeLessThanOrEqual(1);
      expect(c.cost_vs_benchmark.direction).toMatch(own < bench - 1 ? /below/ : own > bench + 1 ? /above/ : /./);
      expect(c.cost_vs_benchmark.ratio).toBeCloseTo(own / bench, 1);
    }
  });
  it('get_overview: Identified excludes walk-ins; the goal counts only people identified by the deadline (live QA)', () => {
    const r: any = run(ctx, 'get_overview').result;
    const T = ctx.s.totals;
    expect(r.totals.identified_via_campaigns).toBe(T.funnel.identified);
    expect(r.totals.identified_external_all_incl_walk_ins).toBe(T.identified);
    expect(r.totals.identified_to_registered_rate).toBeCloseTo(T.funnel.registered / T.funnel.identified, 2);
    const id = r.target_progress.find((p: any) => p.metric === 'identified');
    expect(id.actual_by_deadline).toBe(T.byDeadline.identifiedBefore);
    expect(id.after_deadline).toBe(T.byDeadline.identifiedAfter);
    expect(id.actual_by_deadline + id.after_deadline).toBe(T.identified);
    expect(r.target_rule).toMatch(/deadline/);
  });
  it('get_campaigns: every campaign with decision + reasons; a filter; unknown campaign is an error result', () => {
    const r: any = run(ctx, 'get_campaigns').result;
    expect(r.campaigns.map((c: any) => c.id).sort()).toEqual(ctx.s.campaigns.map(c => c.campaign_id).sort());
    for (const c of r.campaigns) { expect(['SCALE', 'KEEP', 'FIX', 'STOP']).toContain(c.decision); expect(c.reasons.length).toBeGreaterThan(0); }
    const one: any = run(ctx, 'get_campaigns', { campaign: ctx.s.campaigns[0].campaign_name }).result;
    expect(one.campaigns).toHaveLength(1);
    const bad = run(ctx, 'get_campaigns', { campaign: 'Nope Campaign' });
    expect(bad.ok).toBe(false);
    expect(JSON.stringify(bad.result)).toMatch(/Known:/);
  });
  it('diagnose, leaks (no personal data), signal lifts', () => {
    expect((run(ctx, 'diagnose').result as any).flags.length).toBeGreaterThan(0);
    const leaks: any = run(ctx, 'get_leaks').result;
    const json = JSON.stringify(leaks);
    expect(json).not.toMatch(/person_name|"people"|"sample"/);
    for (const p of ds.tables.people.slice(0, 50)) if (String(p.person_name).length > 6) expect(json).not.toContain(String(p.person_name));
    expect((run(ctx, 'get_signal_lifts').result as any).measurable).toBe(true);
  });
  it('simulate_reallocation is labelled an assumption; query + calculate; schema lists what is missing', () => {
    const [a, b] = ctx.s.campaigns.filter(c => c.spend > 0);
    const sim: any = run(ctx, 'simulate_reallocation', { from: a.campaign_id, to: b.campaign_id, amount_inr: 5000 }).result;
    expect(sim.kind).toMatch(/ASSUMPTION/);
    const q: any = run(ctx, 'query', { table: 'registrations', filters: [{ field: 'status_as_of', op: 'eq', value: 'cancelled' }, { field: 'person_type', op: 'eq', value: 'external' }], metrics: [{ agg: 'count_distinct', field: 'person_id' }] }).result;
    expect(q.result[0].count_distinct_person_id).toBe(ctx.s.totals.cancelled);
    const rows: any = run(ctx, 'query', { table: 'registrations', mode: 'rows', limit: 50 }).result;
    expect(rows.rows.length).toBeLessThanOrEqual(20);
    expect(Object.keys(rows.rows[0])).not.toContain('person_name');
    expect((run(ctx, 'calculate', { expression: '10 / 4' }).result as any).result).toBe(2.5);
    const schema: any = run(ctx, 'get_schema').result;
    const missing = schema.not_in_data.map((x: any) => x.concept).join(' | ');
    expect(missing).toMatch(/cancellation reasons/);
    expect(missing).toMatch(/ticket price/);
    expect(schema.tables.registrations.fields).toContain('status_as_of');
  });
  it('list_tasks / list_bets reflect the workspace', () => {
    expect((run(ctx, 'list_tasks').result as any).tasks.length).toBe(ctx.ws.tasks.length);
    expect((run(ctx, 'list_bets').result as any).bets.length).toBe((ctx.ws.bets ?? []).length);
    expect((run(ctx, 'get_bets').result as any).bets.length).toBe(5); // the plan's five bets
  });
  it('propose_task creates NOTHING and validates its input', () => {
    const before = JSON.stringify(ctx.ws);
    const r: any = run(ctx, 'propose_task', { title: 'Call colleges', owner: 'Growth lead', deadline: '2026-01-05', campaign: ctx.s.campaigns[0].campaign_id, kpi: 'show-up', rationale: 'evidence' }).result;
    expect(r).toMatchObject({ status: 'awaiting_user_confirmation', created: false });
    expect(JSON.stringify(ctx.ws)).toBe(before);
    expect(run(ctx, 'propose_task', { title: 't', owner: 'o', rationale: 'r', deadline: 'next week' }).ok).toBe(false);
    expect(run(ctx, 'propose_task', { title: 't', owner: 'o', rationale: 'r', campaign: 'Nope' }).ok).toBe(false);
  });
});

describe('tool argument validation and schema', () => {
  const ctx = ctxFor(ds25, END25);
  it('missing / extra / wrong-type arguments come back as errors, the tool does not run', () => {
    expect(run(ctx, 'simulate_reallocation', { from: 'C01' }).result).toMatchObject({ error: expect.stringMatching(/args\.to is required/) });
    expect(run(ctx, 'get_overview', { hack: 1 }).result).toMatchObject({ error: expect.stringMatching(/not an allowed argument/) });
    expect(run(ctx, 'calculate', { expression: 42 }).result).toMatchObject({ error: expect.stringMatching(/must be a string/) });
    expect(run(ctx, 'query', { table: 'secrets' }).result).toMatchObject({ error: expect.stringMatching(/must be one of/) });
    expect(run(ctx, 'drop_tables').result).toMatchObject({ error: expect.stringMatching(/Unknown tool/) });
  });
  it('get_schema is generated from the real columns: adding a reason column removes "cancellation reasons" from the missing list', () => {
    const p = JSON.parse(JSON.stringify(src)) as SourcePack;
    p.regHistory.columns.push('cancel_reason'); p.regHistory.rows.forEach((r: unknown[]) => r.push(null));
    const s: any = run(ctxFor(buildDataset(p), END25), 'get_schema').result;
    expect(s.not_in_data.map((x: any) => x.concept)).not.toContain('cancellation reasons');
  });
  it('browser tool names = server allow-list; declarations carry JSON schemas', () => {
    expect([...TOOL_NAMES].sort()).toEqual([...ALLOWED_TOOLS].sort());
    for (const d of toolDeclarations()) expect(d.parametersJsonSchema).toMatchObject({ type: 'object' });
  });
});

describe('tools answer differently after a data edit', () => {
  it('removing an admission and cancelling a registration changes get_overview', () => {
    const adm = ds25.tables.checkins.filter(c => c.result === 'admitted' && c.verification === 'verified');
    const once = adm.find(c => adm.filter(x => x.person_id === c.person_id).length === 1)!;
    const reg = ds25.tables.registrations.find(r => r.person_id === once.person_id)!;
    const who = { by: 'user' as const, actor: 't' };
    const edits: Edit[] = [deleteCheckinEdit(ds25, once.event_id, who), statusEdit(ds25, reg.registration_id, 'cancelled', endOfDayIST(END25), who)];
    const before: any = run(ctxFor(ds25, END25), 'get_overview').result;
    const after: any = run(ctxFor(buildDataset(src, edits), END25), 'get_overview').result;
    expect(after.totals.verified_visitors).toBe(before.totals.verified_visitors - 1);
    expect(after.totals.status_counts.cancelled).toBe(before.totals.status_counts.cancelled + 1);
  });
});

describe('conversation loop with a scripted fake model (offline)', () => {
  const ctx = ctxFor(ds25, END25);
  it('calls tools, answers from their results, is grounded, and keeps thought signatures in history', async () => {
    const t = scripted([
      () => [call('get_overview')],
      req => { const o = lastResults(req).get_overview; return [say(`From the data: ${o.totals.verified_visitors.toLocaleString('en-IN')} verified visitors; show-up ${(o.totals.show_up_rate * 100).toFixed(1)}%.`)]; },
    ]);
    const { turn, history } = await runTurn({ prefetch: false, question: 'How many verified visitors did we get?', history: [], ctx, transport: t });
    expect(turn.error).toBeNull();
    expect(turn.steps.map(s => s.name)).toEqual(['get_overview']);
    expect(turn.answer).toContain(ctx.s.totals.visitors.toLocaleString('en-IN'));
    expect(turn.grounding?.grounded).toBe(true);
    expect(t.requests[1].contents.some(c => c.parts.some(p => p.thoughtSignature === 'sig-get_overview'))).toBe(true); // signature sent back
    expect(t.requests[1].contents.at(-1)!.parts[0].functionResponse).toMatchObject({ id: 'call-get_overview', name: 'get_overview' });
    expect(history.at(-1)!.role).toBe('model');
    expect(t.requests[0].context).toContain(END25);
  });

  it('a follow-up question sends the earlier turn as history', async () => {
    const t1 = scripted([() => [call('get_overview')], () => [say('ok')]]);
    const first = await runTurn({ prefetch: false, question: 'Q1', history: [], ctx, transport: t1 });
    const t2 = scripted([() => [say('follow-up answer')]]);
    await runTurn({ prefetch: false, question: 'And by campaign?', history: first.history, ctx, transport: t2 });
    const texts = t2.requests[0].contents.flatMap(c => c.parts.map(p => p.text)).filter(Boolean);
    expect(texts).toEqual(['Q1', 'ok', 'And by campaign?']);
  });

  it('propose_task → card pending → Yes creates ONE task created_by ai; No creates nothing; never twice', async () => {
    const t = scripted([
      () => [call('propose_task', { title: 'Release the waitlist', owner: 'Growth lead', deadline: '2025-04-25', kpi: 'waitlisted count', kpi_target: 0, rationale: 'waitlist leak' })],
      () => [say('I proposed a task; it waits for your confirmation.')],
    ]);
    const { turn, history } = await runTurn({ prefetch: false, question: 'Turn that into a task', history: [], ctx, transport: t });
    expect(turn.proposals).toHaveLength(1);
    expect(turn.proposals[0].state).toBe('pending');
    const conv = withTurn(EMPTY_CONVERSATION, turn, history);
    const n0 = ctx.ws.tasks.length;
    const draft = { title: 'Release the waitlist', description: '', campaign_id: null, owner: 'Growth lead', due: '2025-04-25', status: 'todo' as const, priority: 'P1' as const, kpi: 'waitlisted count', kpi_target: 0 };
    const r = acceptProposal(ctx.ws, conv, turn.id, turn.proposals[0].id, draft, 'Meera');
    expect(r.ws.tasks).toHaveLength(n0 + 1);
    expect(r.ws.tasks.at(-1)).toMatchObject({ created_by: 'ai', title: 'Release the waitlist', kpi_target: 0 });
    expect(r.ws.activity.at(-1)!.text).toMatch(/Meera confirmed a copilot-proposed task/);
    expect(r.conversation.turns[0].proposals[0].state).toBe('accepted');
    expect('copilot' in r.ws).toBe(false); // the conversation never enters the (shared) workspace
    expect(() => acceptProposal(r.ws, r.conversation, turn.id, turn.proposals[0].id, draft, 'Meera')).toThrow(/no longer pending/);
    const d = declineProposal(ctx.ws, conv, turn.id, turn.proposals[0].id, 'Meera');
    expect(d.ws.tasks).toHaveLength(n0);
    expect(d.conversation.turns[0].proposals[0].state).toBe('declined');
  });

  it('invalid arguments and unknown tools are fed back as error results, and the model can recover', async () => {
    const t = scripted([
      () => [call('simulate_reallocation', { from: 'C01' }), call('drop_everything')],
      req => { const r = lastResults(req); return [say(`Errors seen: ${'error' in r.simulate_reallocation && 'error' in r.drop_everything ? 'both' : 'no'}`)]; },
    ]);
    const { turn } = await runTurn({ prefetch: false, question: 'x', history: [], ctx, transport: t });
    expect(turn.steps.map(s => s.ok)).toEqual([false, false]);
    expect(turn.answer).toBe('Errors seen: both');
  });

  it('round cap: a model that never stops calling tools is cut off, history unchanged', async () => {
    const t = scripted([() => [call('get_overview')]]);
    const start: GContent[] = [{ role: 'user', parts: [{ text: 'old' }] }, { role: 'model', parts: [{ text: 'old answer' }] }];
    const { turn, history } = await runTurn({ prefetch: false, question: 'loop forever', history: start, ctx, transport: t });
    expect(t.requests).toHaveLength(MAX_ROUNDS);
    // only the last request asks for an answer with tools off (a model that ignores it is still cut off)
    expect(t.requests.map(r => r.final === true)).toEqual([...Array(MAX_ROUNDS - 1).fill(false), true]);
    expect(turn.error).toMatch(new RegExp(`Stopped after ${MAX_ROUNDS} tool rounds`));
    expect(turn.answer).toBeNull();
    expect(history).toBe(start);
  });

  it('server not configured (501) and network failure: honest error, no answer, history unchanged', async () => {
    const r1 = await runTurn({ prefetch: false, question: 'x', history: [], ctx, transport: scripted([() => ({ error: 'copilot not configured', status: 501 })]) });
    expect([r1.turn.error, r1.turn.errorKind, r1.turn.answer]).toEqual(['Copilot not configured', 'not-configured', null]);
    const r2 = await runTurn({ prefetch: false, question: 'x', history: [], ctx, transport: async () => { throw new Error('offline'); } });
    expect(r2.turn.errorKind).toBe('network');
    expect(r2.turn.error).toMatch(/Can't reach the copilot server/);
    expect(r2.turn.errorDetail).toMatch(/offline/); // raw detail kept for "show working" only
    expect(r2.history).toEqual([]);
  });

  it('same question after a data edit gives a different, correct answer', async () => {
    const adm = ds25.tables.checkins.filter(c => c.result === 'admitted' && c.verification === 'verified');
    const once = adm.find(c => adm.filter(x => x.person_id === c.person_id).length === 1)!;
    const ds2 = buildDataset(src, [deleteCheckinEdit(ds25, once.event_id, { by: 'user', actor: 't' })]);
    const steps = () => scripted([() => [call('get_overview')], req => [say(`${lastResults(req).get_overview.totals.verified_visitors} verified visitors`)]]);
    const a = await runTurn({ prefetch: false, question: 'visitors?', history: [], ctx, transport: steps() });
    const b = await runTurn({ prefetch: false, question: 'visitors?', history: [], ctx: ctxFor(ds2, END25), transport: steps() });
    expect(a.turn.answer).toBe(`${ctx.s.totals.visitors} verified visitors`);
    expect(b.turn.answer).toBe(`${ctx.s.totals.visitors - 1} verified visitors`);
    expect(b.turn.grounding?.grounded).toBe(true);
  });

  it('history trimming never starts on a dangling function response', () => {
    const h: GContent[] = [];
    for (let i = 0; i < 30; i++) h.push({ role: 'user', parts: [{ text: `q${i}` }] }, { role: 'model', parts: [call('get_overview')] }, { role: 'user', parts: [{ functionResponse: { name: 'get_overview', response: {} } }] }, { role: 'model', parts: [{ text: 'a' }] });
    const t = trimHistory(h, 40);
    expect(t.length).toBeLessThanOrEqual(40);
    expect(t[0].role).toBe('user');
    expect(typeof t[0].parts[0].text).toBe('string');
  });
});

describe('grounding check', () => {
  const tools = [{ totals: { verified_visitors: 2050, show_up_rate: 0.6875, net_spend_inr: 274000 }, reasons: ['cost per verified visitor ₹274 is 1.9× blended'] }];
  it('accepts formatted, rounded and scaled numbers from tool results', () => {
    const g = checkGrounding('From the data: 2,050 visitors, show-up 68.8% (≈68.75%), spend ₹2,74,000 (₹2.74 lakh), cost ₹274 at 1.9×.', tools);
    expect(g.missing).toEqual([]);
    expect(g.grounded).toBe(true);
  });
  it('flags numbers that are not in any tool result', () => {
    const g = checkGrounding('We had 2,100 visitors and a 75% show-up.', tools);
    expect(g.missing).toEqual(['2,100', '75%']);
    expect(g.grounded).toBe(false);
  });
  it('bug: a 4-digit count in the 1900–2099 range was skipped as a "year" — it is now checked', () => {
    expect(checkGrounding('We had 2050 verified visitors.', [{ visitors: 2100 }]).missing).toEqual(['2050']);
    expect(checkGrounding('We had 2050 verified visitors.', [{ visitors: 2050 }]).grounded).toBe(true);
    expect(checkGrounding('CampusFest 2025 finished.', [{ event: 'CampusFest 2025' }]).grounded).toBe(true);
  });
  it('ignores dates, ids, small ordinals; allows numbers from the question', () => {
    expect(checkGrounding('As of 2025-04-20, campaign C01 and K-101 are in the top 3.', tools).checked).toBe(0);
    expect(checkGrounding('Moving ₹20,000 would…', tools, 'what if we move 20000?').grounded).toBe(true);
  });
});

describe('server side (no network)', () => {
  const good = { contents: [{ role: 'user', parts: [{ text: 'hi' }] }], tools: toolDeclarations(), context: 'x' };
  it('validates requests: tool allow-list, part types, roles', () => {
    expect(validateRequest(good)).toBeNull();
    expect(validateRequest({ ...good, tools: [{ name: 'shell', description: 'x', parametersJsonSchema: {} }] })).toMatch(/not allowed/);
    expect(validateRequest({ ...good, contents: [{ role: 'user', parts: [{ inlineData: { data: 'x' } }] }] })).toMatch(/not allowed/);
    expect(validateRequest({ ...good, contents: [{ role: 'system', parts: [] }] })).toMatch(/role/);
    expect(validateRequest({ ...good, contents: [] })).toMatch(/non-empty/);
  });
  it('system prompt carries the grounding rules', () => {
    for (const rule of ['ONLY from tool results', 'From the data:', 'Assumption:', 'cannot answer', 'get_schema', 'propose_task', 'Never say a task was created', 'as-of date']) expect(SYSTEM_PROMPT).toContain(rule);
  });
  it('with a key, calls Gemini with system prompt, tools and AUTO calling, and returns the content untouched', async () => {
    vi.resetModules();
    const generateContent = vi.fn(async () => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_overview', args: {} }, thoughtSignature: 'abc' }] } }], usageMetadata: { totalTokenCount: 1 } }));
    vi.doMock('@google/genai', () => ({ GoogleGenAI: class { models = { generateContent }; }, FunctionCallingConfigMode: { AUTO: 'AUTO' } }));
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    try {
      const { default: handler, DEFAULT_MODEL } = await import('../../../api/chat');
      const out: any = {};
      const res: any = { status(c: number) { out.code = c; return res; }, json(b: unknown) { out.body = b; return res; }, setHeader() {} };
      await handler({ method: 'POST', body: good } as any, res);
      expect(out.code).toBe(200);
      expect(out.body.content.parts[0].thoughtSignature).toBe('abc');
      const arg = (generateContent.mock.calls[0] as any[])[0];
      expect(arg.model).toBe(DEFAULT_MODEL);
      expect(arg.config.systemInstruction).toContain('ONLY from tool results');
      expect(arg.config.systemInstruction).toContain('CONTEXT: x');
      expect(arg.config.tools[0].functionDeclarations.map((d: any) => d.name).sort()).toEqual([...ALLOWED_TOOLS].sort());
      expect(arg.config.toolConfig.functionCallingConfig.mode).toBe('AUTO');
    } finally { delete process.env.GEMINI_API_KEY; vi.doUnmock('@google/genai'); vi.resetModules(); }
  });
});

describe('starter questions come from the current diagnosis, with no fixed numbers', () => {
  it.each([['2025', ds25, END25], ['2026', ds26, END26], ['2026 pre-event', ds26, PRE26]] as const)('%s', (_n, ds, d) => {
    const q = starterQuestions(ds, snapshot(ds, d));
    expect(q.length).toBeGreaterThanOrEqual(3);
    const names = ds.tables.campaigns.map(c => String(c.campaign_name));
    for (const x of q) expect(names.reduce((t, n) => t.replace(n, ''), x)).not.toMatch(/\d/);
  });
});

describe('cost labels: overall vs benchmark are never mixed up', () => {
  it('get_overview and get_campaigns carry explicitly labelled, different values (2025 has walk-ins)', () => {
    const ctx = ctxFor(ds25, END25);
    const o: any = run(ctx, 'get_overview').result;
    const overall = o.totals.cost_per_verified_visitor_all_visitors_incl_walk_ins_inr;
    const bench = o.cost_benchmark_for_decisions.cost_per_verified_visitor_campaign_visitors_only_inr;
    expect(overall).toBe(Math.round(ctx.s.totals.cpv!));
    expect(bench).toBe(Math.round(ctx.s.blended.cpv!));
    expect(overall).not.toBe(bench);
    expect(o.cost_labels.why_they_differ).toMatch(/walk-ins/);
    expect(JSON.stringify(o)).not.toMatch(/"cost_per_verified_visitor_inr"/); // no unlabelled overall figure
    const c: any = run(ctx, 'get_campaigns').result;
    expect(c.benchmark_for_decisions_campaign_visitors_only_inr).toBe(bench);
    expect(c.benchmark_label).toMatch(/average cost per visitor across paid campaigns/);
  });
});
