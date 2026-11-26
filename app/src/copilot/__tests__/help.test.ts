// Help / meta questions (system prompt rule 15) and answer rendering. Offline, scripted model.
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import type { SourcePack } from '../../engine/data';
import { evalContext, helpChecks, type EvalFile } from '../evals';
import { runTurn, type Transport } from '../loop';
import { isHelpQuestion, routeQuestion } from '../router';
import { SYSTEM_PROMPT } from '../../../api/chat';
import { Markdown } from '../../ui/Copilot';

const file = JSON.parse(readFileSync(new URL('../../../../docs/copilot-evals.json', import.meta.url), 'utf8')) as EvalFile;
const src = JSON.parse(readFileSync(new URL('../../../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;
const ctx = evalContext(src, file.cases[0], 'Original dataset');
const say = (text: string): Transport => async () => ({ ok: true, content: { role: 'model', parts: [{ text }] }, model: 'scripted' });

describe('help / meta questions', () => {
  it('"what can you do" → plain answer with example questions, no headings, no tools, one model call', async () => {
    expect(SYSTEM_PROMPT).toMatch(/HELP \/ META QUESTIONS/);
    for (const q of ['What is this?', 'How do I use this?', 'What can you do?']) { expect(isHelpQuestion(q), q).toBe(true); expect(routeQuestion(q)).toEqual([]); }
    expect(isHelpQuestion('What is our cost per visitor?')).toBe(false);
    let calls = 0;
    const plain = 'The Growth Center is a dashboard for the fest\'s attendee growth: Overview says whether we are on track, Channels which campaigns to scale or stop, Diagnose where people are lost. I answer questions about the loaded data and check every number against the dashboard.\nTry asking:\n- Which campaign has the worst show-up?\n- Where are we losing the most people?\n- What should we fix first?';
    const t: Transport = async req => { calls++; return say(plain)(req); };
    const { turn } = await runTurn({ question: 'What can you do?', history: [], ctx, transport: t });
    expect(calls).toBe(1);
    expect(turn.prefetched).toBeUndefined();
    expect(turn.steps).toEqual([]);
    expect(helpChecks(turn.answer!).filter(c => !c.pass)).toEqual([]);
    // the same content forced into the data template fails the help checks
    expect(helpChecks(`From the data: 2,050 verified visitors.\nAssumption: none.`).some(c => !c.pass)).toBe(true);
  });
  it('live finding: the event name\'s year in a help answer is not flagged as an unchecked number', async () => {
    const live = `I am your Growth Analyst copilot for ${ctx.s.event.event_name}.\nThe Growth Command Center helps you track attendee growth.\nTry:\n- Are we on track?\n- Which campaign should we stop?`;
    const { turn } = await runTurn({ question: 'What can you do?', history: [], ctx, transport: say(live) });
    expect(turn.grounding?.grounded).toBe(true);
    expect(helpChecks(turn.answer!).filter(c => !c.pass)).toEqual([]);
  });
});

describe('answers render markdown', () => {
  it('bold, bullets, numbered lists and a short table; raw HTML is escaped', () => {
    const html = renderToStaticMarkup(createElement(Markdown, { text: '**Paid Social** is weakest.\n- one\n- two\n1. first\n2. second\n| Campaign | Show-up |\n|---|---|\n| A | 50% |\n<script>x</script>' }));
    expect(html).toContain('<b>Paid Social</b>');
    expect(html).toMatch(/<ul><li>one<\/li><li>two<\/li><\/ul>/);
    expect(html).toMatch(/<ol><li>first<\/li><li>second<\/li><\/ol>/);
    expect(html).toMatch(/<table class="md-table"><thead><tr><th>Campaign<\/th><th>Show-up<\/th><\/tr><\/thead><tbody><tr><td>A<\/td><td>50%<\/td><\/tr><\/tbody><\/table>/);
    expect(html).not.toContain('<script>');
  });
});
