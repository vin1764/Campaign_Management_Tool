// M3 robustness: ~30 perturbed variants of both datasets (dropped rows, a deleted campaign, a no-spend campaign,
// a refund, zero budget, everything cancelled, no check-ins, a one-day event, dates shifted a year, conflicting
// duplicate ids, …). For each: no function throws, no NaN / Infinity anywhere, and the funnel invariants hold.
// Deterministic (seeded). Also writes the "odd but valid" upload used by the browser check.
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type RawTable, type SourcePack } from '../data';
import { bottleneckStrip, taskDraftFromFlag, taskDraftFromLeak } from '../diagnosis';
import { applyEditsToPack, packToXlsxBytes } from '../exportXlsx';
import { importAttendeeXlsx } from '../importXlsx';
import { diagnose, elasticityTable, leaks, signalLifts, simulateReallocation } from '../insights';
import { snapshot } from '../metrics';
import { defaultCampaignOrder, funnelSteps, outcomeShares, personaRollup, targetProgress, targetVersions } from '../overview';
import { seedTasks } from '../workspace';
import { TOOLS, type ToolContext } from '../../copilot/tools';
import { seedWorkspace } from '../workspace';
import { clone, fixture, generated, repoFile } from './helpers';
import { weekActions } from '../../ui/actions';
import { channelsVerdict, diagnoseVerdict, flagsTitle, funnelTitle, leaksTitle, moneyTitle, overviewVerdict, signalsSummary, words } from '../../ui/verdicts';

const src25 = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
const col = (t: RawTable, name: string) => t.columns.indexOf(name);
const T = (p: SourcePack, k: string) => p[k] as RawTable;
const shiftYear = (v: unknown) => (typeof v === 'string' ? v.replace(/^(\d{4})(-\d\d-\d\d)/, (_, y, r) => `${Number(y) + 1}${r}`) : v);

type Perturb = { name: string; fn: (p: SourcePack, r: () => number) => void };
const PERTURBATIONS: Perturb[] = [
  { name: 'drop 30% of interactions, registrations and check-ins', fn: (p, r) => { for (const k of ['interactions', 'registrations', 'checkins']) T(p, k).rows = T(p, k).rows.filter(() => r() > 0.3); } },
  { name: 'delete a whole campaign (its daily rows too; people keep the dangling reference)', fn: p => { const id = T(p, 'campaigns').rows[0][col(T(p, 'campaigns'), 'campaign_id')]; T(p, 'campaigns').rows.splice(0, 1); T(p, 'daily').rows = T(p, 'daily').rows.filter(x => x[col(T(p, 'daily'), 'campaign_id')] !== id); } },
  { name: 'add a campaign with no spend and no people', fn: p => { const c = T(p, 'campaigns'); const row = [...c.rows[0]]; row[col(c, 'campaign_id')] = 'CZZ'; row[col(c, 'campaign_name')] = 'Fuzz no-spend'; row[col(c, 'channel')] = 'fuzz_channel'; c.rows.push(row); } },
  { name: 'a negative spend (refund) on one day', fn: p => { const d = T(p, 'daily'); d.rows[0][col(d, 'marketing_spend_inr')] = -5000; } },
  { name: 'refunds larger than the spend for a campaign', fn: p => { const d = T(p, 'daily'); const cid = d.rows[0][col(d, 'campaign_id')]; for (const r of d.rows) if (r[col(d, 'campaign_id')] === cid) r[col(d, 'marketing_spend_inr')] = -1000; } },
  { name: 'every target with a zero budget', fn: p => { const t = T(p, 'targets'); for (const r of t.rows) r[col(t, 'marketing_budget_inr')] = 0; } },
  { name: 'no targets at all', fn: p => { T(p, 'targets').rows = []; } },
  { name: 'all registrations cancelled', fn: p => { const h = T(p, 'regHistory'); for (const r of h.rows) r[col(h, 'status')] = 'cancelled'; } },
  { name: 'no check-ins', fn: p => { T(p, 'checkins').rows = []; } },
  { name: 'no interactions and no daily rows', fn: p => { T(p, 'interactions').rows = []; T(p, 'daily').rows = []; } },
  { name: 'single-day event', fn: p => { const e = p.event; e.rows[0][col(e, 'event_ends_at')] = String(e.rows[0][col(e, 'event_starts_at')]).replace(/T.*/, 'T23:00:00+05:30'); } },
  { name: 'every date shifted by a year', fn: p => { for (const k of ['event', 'targets', 'campaigns', 'daily', 'people', 'interactions', 'registrations', 'regHistory', 'checkins']) for (const r of T(p, k).rows) for (let j = 0; j < r.length; j++) r[j] = shiftYear(r[j]); } },
  { name: 'duplicate ids with different content', fn: (p, r) => { for (const k of ['people', 'registrations', 'checkins']) { const t = T(p, k); const extra = t.rows.filter(() => r() < 0.05).map(x => x.map((v, j) => (j === 0 || typeof v !== 'string' ? v : `${v}-dup`))); t.rows.push(...extra); } } },
  { name: 'random nulls in non-key cells', fn: (p, r) => { for (const k of ['people', 'interactions', 'registrations', 'checkins', 'daily']) for (const row of T(p, k).rows) for (let j = 1; j < row.length; j++) if (r() < 0.03) row[j] = null; } },
  { name: 'everything at once (lite)', fn: (p, r) => { for (const i of [2, 3, 5, 8, 10]) PERTURBATIONS[i].fn(p, r); } },
];

const BAD: string[] = [];
function scan(x: unknown, path: string, depth = 0): void {
  if (depth > 12 || BAD.length > 5) return;
  if (typeof x === 'number') { if (!Number.isFinite(x)) BAD.push(`${path} = ${x}`); return; }
  if (typeof x === 'string') { if (/\bNaN\b|Infinity/.test(x)) BAD.push(`${path} text: ${x.slice(0, 80)}`); return; }
  if (Array.isArray(x)) { x.slice(0, 400).forEach((v, i) => scan(v, `${path}[${i}]`, depth + 1)); return; }
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) scan(v, `${path}.${k}`, depth + 1);
}

function exercise(p: SourcePack): void {
  const ds = buildDataset(p);
  const ev = ds.event;
  const start = String(ev.history_start).slice(0, 10), evStart = String(ev.event_starts_at).slice(0, 10), end = String(ev.history_end).slice(0, 10);
  const dates = [...new Set([start, evStart, end].filter(d => /^\d{4}-\d\d-\d\d$/.test(d)))];
  for (const d of dates) {
    const s = snapshot(ds, d);
    const F = s.totals.funnel, S = s.totals.side;
    expect(F.registered >= F.confirmed && F.confirmed >= F.reachedGate && F.reachedGate >= F.admitted, `${d} nested funnel`).toBe(true);
    expect(F.admitted + S.attendedWithoutConfirming + S.attendedWithoutRegistering + S.walkIns, `${d} visitors identity`).toBe(s.totals.visitors);
    const dg = diagnose(s);
    const dec = new Map(dg.recommendations.map(r => [r.campaign_id, r.decision]));
    const lk = leaks(ds, d);
    const out = {
      s, dg, lk, sig: signalLifts(ds, d), bn: bottleneckStrip(s), fs: funnelSteps(s), tp: targetProgress(s), tv: targetVersions(s),
      order: defaultCampaignOrder(s, dec).map(c => c.campaign_id), per: personaRollup(s), sh: [outcomeShares(s, 'campaign'), outcomeShares(s, 'persona')],
      el: elasticityTable(s), seed: seedTasks(ds, d),
      sim: s.campaigns.length >= 2 ? simulateReallocation(s, s.campaigns[0].campaign_id, s.campaigns[1].campaign_id, 1000) : null,
      drafts: [...lk.slice(0, 3).map(l => taskDraftFromLeak(l, s, 'me')), ...dg.flags.slice(0, 3).map(f => taskDraftFromFlag(f, s, 'me'))],
      // the screens' computed sentences must read correctly on odd data too
      verdicts: [overviewVerdict(s, targetProgress(s), bottleneckStrip(s)), channelsVerdict(s, dg.recommendations), diagnoseVerdict(bottleneckStrip(s)),
        funnelTitle(bottleneckStrip(s)), moneyTitle(s), leaksTitle(lk), flagsTitle(dg.flags), signalsSummary(signalLifts(ds, d))],
      week: weekActions(s, bottleneckStrip(s), lk, dg.flags, dg.recommendations, 'me'),
    };
    for (const v of [...out.verdicts, ...out.week.map(x => x.text)]) expect(v, v).not.toMatch(/undefined|null\b|NaN|Infinity/);
    expect(out.week.length).toBeLessThanOrEqual(3);
    for (const v of out.verdicts.slice(0, 3)) expect(words(v), `${d}: ${v}`).toBeLessThanOrEqual(25);
    const ctx = { ds, s, asOf: d, ws: seedWorkspace(ds, d), datasetLabel: 'fuzz' } as unknown as ToolContext;
    const tools = Object.fromEntries(TOOLS.filter(t => !['propose_task', 'calculate', 'query'].includes(t.name)).map(t => [t.name, t.run(ctx, {})]));
    BAD.length = 0; scan(out, d); scan(tools, `${d}.tools`);
    expect(BAD, `${d}: ${BAD.join(' | ')}`).toEqual([]);
  }
}

const bases: [string, () => SourcePack][] = [['2025', () => clone(src25)], ['2026', generated]];
const variants = bases.flatMap(([bn, get]) => PERTURBATIONS.map((pt, i) => ({ label: `${bn} · ${pt.name}`, make: () => { const p = get(); pt.fn(p, rng(1000 + i)); return p; } })));

describe('fuzz: perturbed datasets never break the engine', () => {
  it('the scanner itself catches NaN / Infinity in numbers and text (self-test)', () => {
    BAD.length = 0; scan({ a: [1, { b: NaN }], c: 'cost ₹Infinity', d: null }, 'x');
    expect(BAD).toEqual(['x.a[1].b = NaN', 'x.c text: cost ₹Infinity']);
    BAD.length = 0;
  });
  it('there are about 30 variants', () => expect(variants.length).toBeGreaterThanOrEqual(30));
  it.each(variants)('$label', ({ make }) => { exercise(make()); });
});

describe('the odd-but-valid upload used by the browser check', () => {
  it('passes the upload validator and is written to fixtures/odd-valid.xlsx', () => {
    const p = generated(); // the smaller dataset keeps the committed fixture small
    for (const i of [2, 3, 5, 10]) PERTURBATIONS[i].fn(p, rng(7)); // no-spend campaign, refund, zero budget, one-day event
    const bytes = packToXlsxBytes(applyEditsToPack(p, []));
    const r = importAttendeeXlsx(bytes);
    if (!r.ok) throw new Error(JSON.stringify(r.errors.slice(0, 3)));
    exercise(r.pack);
    if (process.env.WRITE_FIXTURES) writeFileSync(fixture('odd-valid.xlsx'), bytes);
    expect(importAttendeeXlsx(readFileSync(fixture('odd-valid.xlsx'))).ok).toBe(true);
  });
});
