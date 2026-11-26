// Section-aware "Ask": computed suggestions on every dataset, the About line reaches the model's payload, and each
// section's tools are pre-fetched — measured with a scripted fake model (average model calls per question).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../../engine/data';
import { importAttendeeXlsx } from '../../engine/importXlsx';
import { leaks } from '../../engine/insights';
import { snapshot } from '../../engine/metrics';
import { seedWorkspace } from '../../engine/workspace';
import { fixture, generated, repoFile } from '../../engine/__tests__/helpers';
import { problems } from '../../ui/problems';
import { bottleneckStrip } from '../../engine/diagnosis';
import { diagnose } from '../../engine/insights';
import { runTurn, type GContent, type Transport, type ChatRequest } from '../loop';
import { aboutLine, SECTIONS, suggestionsFor, type About, type SectionId } from '../sections';
import type { ToolContext } from '../tools';

const src25 = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const odd = importAttendeeXlsx(readFileSync(fixture('odd-valid.xlsx')));
if (!odd.ok) throw new Error('odd fixture must import');
const DATASETS: [string, SourcePack][] = [['2025', src25], ['2026 generated', generated()], ['odd file', odd.pack]];
const IDS = Object.keys(SECTIONS) as SectionId[];

describe.each(DATASETS)('suggestions (%s)', (_n, pack) => {
  const ds = buildDataset(pack);
  const end = String(ds.event.history_end).slice(0, 10);
  const days = [...new Set([String(ds.event.history_start).slice(0, 10), end])].filter(d => /^\d{4}-\d\d-\d\d$/.test(d));
  it.each(days)('as of %s: every section (and campaign / problem / bet rows) gets ≤ 3 suggestions, ≤ 15 words, no NaN / undefined, real names', d => {
    const s = snapshot(ds, d);
    const ws = seedWorkspace(ds, d);
    const names = new Set(s.campaigns.map(c => c.campaign_name));
    const check = (a: About) => {
      const q = suggestionsFor(a, ds, s, ws, 'Growth lead');
      expect(q.length, `${a.section}`).toBeLessThanOrEqual(3);
      for (const x of q) {
        expect(x.trim().split(/\s+/).length, x).toBeLessThanOrEqual(15);
        expect(x).not.toMatch(/NaN|undefined|null|Infinity|\[object/);
      }
      return q;
    };
    for (const id of IDS) check({ section: id, entities: [], asOf: d });
    // a campaign row's suggestions name that campaign (an entity that exists in the active data)
    for (const c of s.campaigns) {
      const q = check({ section: 'channels-table', entities: [{ kind: 'campaign', id: c.campaign_id, label: c.campaign_name }], asOf: d });
      expect(q.length).toBeGreaterThan(0);
      expect(q.every(x => x.includes(c.campaign_name.length <= 28 ? c.campaign_name : c.campaign_name.slice(0, 20))), q.join(' | ')).toBe(true);
    }
    // general suggestions only name campaigns of this dataset
    const other = ['Paid Social', 'Creator Partners', 'Reels Ads', 'City Radio Spots'].filter(n => !names.has(n));
    for (const id of IDS) for (const q of suggestionsFor({ section: id, entities: [], asOf: d }, ds, s, ws, 'Growth lead')) for (const n of other) expect(q).not.toContain(n);
    const dg = diagnose(s);
    for (const p of problems(s, bottleneckStrip(s), leaks(ds, d, s.assumptions), dg.flags, 'me')) check({ section: 'diagnose-problems', entities: [{ kind: 'problem', id: p.key, label: p.title }], asOf: d });
    for (const b of ws.bets ?? []) check({ section: 'manage-bets', entities: [{ kind: 'bet', id: b.id, label: b.name }], asOf: d });
  });
});

/** a scripted model: calls each tool it needs (one per round) until it has them, then answers */
function scripted(needs: string[], calls: { n: number; requests: ChatRequest[] }): Transport {
  return async req => {
    calls.n++; calls.requests.push(JSON.parse(JSON.stringify(req)) as ChatRequest); // a copy: the loop keeps appending to its array
    const lastQ = req.contents.map((c, i) => ({ c, i })).filter(x => x.c.role === 'user' && x.c.parts.some(p => typeof p.text === 'string')).at(-1)!.i;
    const have = new Set<string>();
    const text = req.contents[lastQ].parts[0].text ?? '';
    for (const m of (text.split('PRE-FETCHED TOOL RESULTS')[1] ?? '').matchAll(/^(\w+): /gm)) have.add(m[1]);
    for (const c of req.contents.slice(lastQ + 1)) for (const p of c.parts) if (p.functionResponse) have.add(p.functionResponse.name);
    const missing = needs.find(t => !have.has(t));
    const content: GContent = missing && !req.final ? { role: 'model', parts: [{ functionCall: { name: missing, args: {} } }] } : { role: 'model', parts: [{ text: 'Done.' }] };
    return { ok: true, content, model: 'scripted' };
  };
}

describe('the About chip travels with the question, and the router pre-fetches the section', () => {
  const ds = buildDataset(src25);
  const s = snapshot(ds, '2025-04-20');
  const ctx: ToolContext = { ds, s, ws: seedWorkspace(ds, '2025-04-20'), asOf: '2025-04-20', datasetLabel: 'test' };
  it('section id, entity ids and the as-of date are in the first user message the model receives', async () => {
    const about: About = { section: 'channels-table', entities: [{ kind: 'campaign', id: 'C03', label: 'Paid Social' }], asOf: '2025-04-20' };
    const calls = { n: 0, requests: [] as ChatRequest[] };
    const { turn, history } = await runTurn({ question: 'How is this doing?', history: [], ctx, transport: scripted(['get_campaigns'], calls), about, busyRetries: 0 });
    const first = calls.requests[0].contents.at(-1)!.parts[0].text!;
    expect(first.startsWith(aboutLine(about))).toBe(true);
    expect(first).toMatch(/section=channels-table/);
    expect(first).toMatch(/entities=campaign:C03 \("Paid Social"\)/);
    expect(first).toMatch(/as_of=2025-04-20/);
    expect(turn.about).toEqual(about);
    expect(turn.prefetched).toContain('get_campaigns');
    // the saved history keeps the About line, so a follow-up still knows what "this" is
    expect(history[0].parts[0].text).toMatch(/^ABOUT section=channels-table/);
  });

  it('per section: with the About chip a vague question needs ONE model call on average; without it, more', async () => {
    const vague = 'Tell me more about this.';
    let withAbout = 0, without = 0;
    for (const id of IDS) {
      const needs = SECTIONS[id].tools;
      const a = { n: 0, requests: [] as ChatRequest[] }, b = { n: 0, requests: [] as ChatRequest[] };
      await runTurn({ question: vague, history: [], ctx, transport: scripted(needs, a), about: { section: id, entities: [], asOf: ctx.asOf }, busyRetries: 0 });
      await runTurn({ question: vague, history: [], ctx, transport: scripted(needs, b), busyRetries: 0 });
      expect(a.n, id).toBe(1);
      withAbout += a.n; without += b.n;
    }
    const avgWith = withAbout / IDS.length, avgWithout = without / IDS.length;
    console.log(`average model calls per question: with About ${avgWith.toFixed(2)}, without ${avgWithout.toFixed(2)} (${IDS.length} sections)`);
    expect(avgWith).toBe(1);
    expect(avgWithout).toBeGreaterThan(1.5);
  });
});
