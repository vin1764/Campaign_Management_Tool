// "Why" questions (system prompt rule 14): two parts — (a) what the data shows, as correlates from tool results;
// (b) what the data cannot establish, the missing field named via get_schema, plus a hypothesis labelled
// "Assumption" and how to test it — staying on the asked stage first. Scripted models, offline.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SourcePack } from '../../engine/data';
import { evalContext, scoreTurn, type EvalFile } from '../evals';
import { runTurn, type GContent, type Transport } from '../loop';
import { generated } from '../../engine/__tests__/helpers';
import { SYSTEM_PROMPT } from '../../../api/chat';

const file = JSON.parse(readFileSync(new URL('../../../../docs/copilot-evals.json', import.meta.url), 'utf8')) as EvalFile;
const src25 = JSON.parse(readFileSync(new URL('../../../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;
const q15 = file.cases.find(c => c.id === 'q15')!;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const n = (x: number) => x.toLocaleString('en-IN');

/** A model that gathers diagnose, get_signal_lifts, get_campaigns and get_schema (pre-fetched or by calling), then answers with `write`. */
function scripted(write: (r: Record<string, any>) => string): Transport {
  return async req => {
    const lastQ = req.contents.map((c, i) => ({ c, i })).filter(x => x.c.role === 'user' && x.c.parts.some(p => typeof p.text === 'string')).at(-1)!.i;
    const r: Record<string, any> = {};
    const text = req.contents[lastQ].parts[0].text ?? '';
    const pre = text.split('PRE-FETCHED TOOL RESULTS')[1];
    if (pre) for (const m of pre.matchAll(/^(\w+): (\{.*\})$/gm)) r[m[1]] = JSON.parse(m[2]);
    for (const c of req.contents.slice(lastQ + 1)) for (const p of c.parts) if (p.functionResponse) r[p.functionResponse.name] = p.functionResponse.response.result;
    const missing = ['diagnose', 'get_signal_lifts', 'get_campaigns', 'get_schema'].find(t => !(t in r));
    const content: GContent = missing && !req.final
      ? { role: 'model', parts: [{ functionCall: { name: missing, args: {} } }] }
      : { role: 'model', parts: [{ text: write(r) }] };
    return { ok: true, content, model: 'scripted' };
  };
}

/** The answer rule 14 asks for, every number copied from a tool result. */
const twoPart = (r: Record<string, any>) => {
  const gate = r.diagnose.bottleneck.find((b: any) => /Reached the gate/.test(b.step));
  const worst = r.get_campaigns.campaigns.filter((c: any) => c.show_up_rate != null).sort((a: any, b: any) => a.show_up_rate - b.show_up_rate)[0];
  const sig = r.get_signal_lifts.signals.find((s: any) => s.verdict === 'predicts show-up') ?? r.get_signal_lifts.signals[0];
  const missing = r.get_schema.not_in_data.find((x: any) => /show up/.test(x.concept)) ?? r.get_schema.not_in_data[0];
  return [
    `What the data shows (correlates, not causes):`,
    `- Show-up is lost at Confirmed → Reached the gate: ${n(gate.people_lost)} confirmed people never reached the gate (rate ${pct(gate.rate)}).`,
    `- ${worst.name} has the lowest show-up: ${pct(worst.show_up_rate)}.`,
    `- Registrants who did "${sig.signal}" showed up at ${pct(sig.with_signal_show_up)} vs ${pct(sig.without_show_up)} without it.`,
    `What the data cannot establish: the reason itself. It does not record ${missing.concept}, so no field says why people stayed away.`,
    `Assumption: a reminder from the person who acquired them would raise show-up. Test it: send it to half of ${worst.name}'s confirmed registrants and measure show-up against the other half.`,
  ].join('\n');
};

describe('"why" answers: two parts, on the asked stage', () => {
  it('the system prompt carries the rule', () => {
    expect(SYSTEM_PROMPT).toMatch(/"WHY" QUESTIONS/);
    expect(SYSTEM_PROMPT).toMatch(/What the data cannot establish/);
    expect(SYSTEM_PROMPT).toMatch(/Confirmed → Reached the gate first/);
  });

  it.each([['2025', () => src25], ['2026 generated', generated]] as const)('a compliant two-part answer passes every check, grounded in tool results (%s)', async (_n, get) => {
    const ctx = evalContext(get(), q15, 'test');
    const { turn } = await runTurn({ question: q15.question, history: [], ctx, transport: scripted(twoPart), busyRetries: 0 });
    const s = scoreTurn(q15, ctx, turn);
    expect(s.checks.filter(c => !c.pass).map(c => `${c.name}: ${c.detail}`)).toEqual([]);
    expect(s.checks.filter(c => c.name.startsWith('why:'))).toHaveLength(4);
    expect(turn.steps.map(x => x.name)).toEqual(expect.arrayContaining(['get_schema', 'get_signal_lifts', 'diagnose']));
  });

  it('a cause stated as fact, or an answer that starts at the wrong stage, fails the "why" checks', async () => {
    const ctx = evalContext(src25, q15, 'test');
    const asFact = (r: Record<string, any>) => `Students skipped the fest because of exams. ${r.get_campaigns.campaigns[0].name} should run more ads.`;
    const s1 = scoreTurn(q15, ctx, (await runTurn({ question: q15.question, history: [], ctx, transport: scripted(asFact), busyRetries: 0 })).turn);
    const failed1 = s1.checks.filter(c => !c.pass).map(c => c.name);
    expect(failed1).toEqual(expect.arrayContaining(['why: correlates from the data (labelled, grounded, with numbers)', 'why: hypothesis labelled Assumption, with how to test it']));
    expect(s1.pass).toBe(false);
    const wrongStage = (r: Record<string, any>) => {
      const reg = r.diagnose.bottleneck.find((b: any) => /Identified → Registered/.test(b.step));
      return `What the data shows: Identified → Registered loses ${n(reg.people_lost)} people (${pct(reg.rate)}).\n` + twoPart(r);
    };
    const s2 = scoreTurn(q15, ctx, (await runTurn({ question: q15.question, history: [], ctx, transport: scripted(wrongStage), busyRetries: 0 })).turn);
    expect(s2.checks.find(c => c.name.startsWith('why: stays on the asked stage'))?.pass).toBe(false);
  });
});
