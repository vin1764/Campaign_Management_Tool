// Numbers check: every number the Part 1 deck states that the 2025 data can reproduce is COMPUTED by the engine and
// compared here with the deck's value (the deck values live only in this test and in the README "Numbers check").
// A value that differs is NOT forced: it is pinned as computed, with the reason, and listed in the README.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDataset, type SourcePack } from '../data';
import { snapshot } from '../metrics';
import { personaRollup } from '../overview';
import { clickRate, formFunnel, gatePassRate, gateRejections, per100Identified } from '../deck';
import { confirmationCurve, forecastAt, paceLine, referenceRates, weeklyConfirmed } from '../pace';
import { betViews, flagFor, guardrails, paceView, PLAN_DEFAULT, pendingFields, tierRows, validatePlan, type PlanConfig } from '../plan';
import { fixture, generated, repoFile } from './helpers';
import { importAttendeeXlsx } from '../importXlsx';

const src = JSON.parse(readFileSync(repoFile('app/public/data/source.json'), 'utf8')) as SourcePack;
const ds = buildDataset(src);
const s = snapshot(ds, '2025-04-20');
const pct = (x: number | null) => Math.round((x ?? NaN) * 100);
const persona = (n: string) => personaRollup(s).rows.find(r => r.persona === n)!;

describe('deck numbers reproduced from the 2025 data', () => {
  it('2,050 verified visitors; ₹134 per visitor; show-up 79%', () => {
    expect(s.totals.visitors).toBe(2050);
    expect(Math.round(s.totals.cpv!)).toBe(134);
    expect(pct(s.totals.showRate)).toBe(79);
    expect(s.totals.funnel.reachedGate).toBe(1985); // ÷ 2,500 confirmed
  });
  it('Scrollers: 59% show-up (Paid Social 59%, Creators 60%) and 36% attend', () => {
    const sc = persona('Scrollers');
    expect(pct(sc.showRate)).toBe(59);
    expect(pct(sc.attendRate)).toBe(36);
    expect(s.campaigns.filter(c => c.channel === 'paid_social' || c.channel === 'creators').map(c => pct(c.showRate))).toEqual([59, 60]);
  });
  it('Plus-ones / Crew / Seekers rates (show-up, attend) — computed; the deck values are in the hand-off', () => {
    // pinned as computed: Plus-ones 91% / 66%, Crew 91% / 73%, Seekers 87% / 67%
    expect(['Plus-ones', 'Crew', 'Seekers'].map(n => [pct(persona(n).showRate), pct(persona(n).attendRate)])).toEqual([[91, 66], [91, 73], [87, 67]]);
  });
  it('confirmation curve 39 / 53 / 78% at 6 / 4 / 2 weeks out (registered before that date, of those finally confirmed)', () => {
    const c = confirmationCurve(ds)!;
    expect(c.finalConfirmed).toBe(2500);
    const at = (w: number) => pct(c.points.find(p => p.weeksOut === w)!.share);
    expect([at(6), at(4), at(2)]).toEqual([39, 53, 78]);
  });
  it('pace lines: curve × 3,010 → 1,170 / 1,600 / 2,350 and × 4,200 → 1,640 / 2,230 / 3,280', () => {
    const c = confirmationCurve(ds)!;
    expect(paceLine(c, 3010, [6, 4, 2]).map(p => p.confirmed)).toEqual([1170, 1600, 2350]);
    expect(paceLine(c, 4200, [6, 4, 2]).map(p => p.confirmed)).toEqual([1640, 2230, 3280]);
    // and from the plan file (targets are plan inputs, not code)
    expect(PLAN_DEFAULT.targets.confirmed).toEqual({ base: 3010, stretch: 4200 });
  });
  it('60 gate rejections via ambassadors (confirmed, reached the gate, not let in)', () => {
    const g = gateRejections(s);
    expect(g.find(x => x.channel === 'ambassadors')!.rejected).toBe(60);
    expect(g.filter(x => x.channel !== 'ambassadors').every(x => x.rejected === 0)).toBe(true);
    expect(pct(gatePassRate(s, ['ambassadors']))).toBe(87); // 390 of 450
  });
  it('form: 425 never opened it, 275 quit, completion 91%', () => {
    const f = formFunnel(ds, '2025-04-20');
    expect([f.neverOpened, f.quit, pct(f.completion)]).toEqual([425, 275, 91]);
    expect(f.identified).toBe(3500);
  });
  it('referred per 100 identified — computed (deck value in the hand-off); ad click rate of paid channels', () => {
    expect(Math.round(per100Identified(s, ['referrals'])! * 10) / 10).toBe(11.7); // 410 of 3,500
    expect(Math.round(clickRate(s, ['paid_social', 'creators'])! * 1000) / 10).toBe(2.3);
  });
});

describe('plan layer on 2025 (replay against the 2026 plan)', () => {
  const ref = referenceRates(ds)!;
  it('reference rates come from the data: busiest-day share, walk-in ratio, show-up per channel', () => {
    expect(Math.round(ref.busiestDayShare! * 1000) / 10).toBe(69.8); // 1,430 of 2,050
    expect(Math.round(ref.walkInRatio! * 1000) / 10).toBe(6.5); // 125 of 1,925
    expect(pct(ref.showUpByChannel.paid_social)).toBe(59);
  });
  it('forecast = confirmed × each channel show-up + walk-ins; after the fest it is the reached-the-gate count + walk-ins', () => {
    const f = forecastAt(ds, s, ref);
    expect(f.confirmed).toBe(2500);
    expect(f.visitors).toBe(1985 + 125);
    const pre = snapshot(ds, '2025-03-01');
    const fp = forecastAt(ds, pre, ref);
    expect(fp.byChannel.every(c => c.showUpBasis === 'reference')).toBe(true);
    expect(fp.visitors).toBe(Math.round(fp.byChannel.reduce((a, c) => a + c.confirmed * c.showUp!, 0) * (1 + ref.walkInRatio!)));
  });
  it('replaying 2025: behind the base pace six weeks out → the plan rule "spend the reserve" is flagged', () => {
    const pre = snapshot(ds, '2025-03-01');
    const v = paceView(PLAN_DEFAULT, ds, pre, ref, weeklyConfirmed(ds, pre.asOf, [12, 10, 8, 6, 4, 2, 0]));
    expect(v.available).toBe(true);
    expect(v.baseNow).toBe(Math.round(3010 * ref.curve!.points.find(p => p.weeksOut === 6)!.share));
    expect(v.status).toBe('behind base');
    expect(v.flag!.action).toMatch(/reserve/);
    expect(v.weeks.find(w => w.weeksOut === 6)).toMatchObject({ base: 1170, stretch: 1640 });
  });
  it('ahead of stretch → the cap check, with the cap from the plan', () => {
    const lowPlan: PlanConfig = { ...PLAN_DEFAULT, targets: { confirmed: { base: 500, stretch: 600 } }, guardrails: { ...PLAN_DEFAULT.guardrails, busiest_day_cap: 1234 } };
    const v = paceView(lowPlan, ds, snapshot(ds, '2025-03-15'), ref, []);
    expect(v.status).toBe('ahead of stretch');
    expect(v.flag!.action).toBe('Check the busiest day against the 1,234 cap.');
  });
  it('guardrails: busiest day vs the cap, spend pending without plan spend, ₹ per visitor vs ₹134', () => {
    const f = forecastAt(ds, s, ref);
    const g = guardrails(PLAN_DEFAULT, s, ref, f);
    expect(g.find(x => x.id === 'busiest-day')).toMatchObject({ value: 1430, limit: 3000, ok: true });
    expect(g.find(x => x.id === 'spend')!.ok).toBeNull();
    expect(g.find(x => x.id === 'cost')).toMatchObject({ limit: 134, ok: true });
    const withSpend: PlanConfig = { ...PLAN_DEFAULT, channels: Object.fromEntries(Object.keys(PLAN_DEFAULT.channels).map(k => [k, { base_spend_inr: 274000 / 7, stretch_spend_inr: null }])) };
    expect(guardrails(withSpend, s, ref, f).find(x => x.id === 'spend')).toMatchObject({ ok: true });
  });
  it('tiers: last edition actual is computed; plan tiers come from the file (pending ones are marked)', () => {
    const t = tierRows(PLAN_DEFAULT, ref);
    expect(t[0]).toMatchObject({ visitors: 2050, source: 'computed' });
    expect(Math.round(t[0].costPerVisitor!)).toBe(134);
    expect(t.slice(1).map(x => x.name)).toEqual(['Base', 'Expected', 'Stretch', 'Ceiling']);
    const filled = tierRows({ ...PLAN_DEFAULT, tiers: [{ id: 'base', name: 'Base', visitors: 2400, spend_inr: 300000 }] }, ref);
    expect(filled[1]).toMatchObject({ visitors: 2400, vs2025: 350, costPerVisitor: 125, pending: false });
  });
});

describe('bets: indicators live from the data, flags from the plan rules', () => {
  const ref = referenceRates(ds)!;
  it('every live indicator has a value on 2025; manual ones wait for the owner', () => {
    const v = betViews(PLAN_DEFAULT, ds, s, ref, []);
    expect(v).toHaveLength(5);
    for (const b of v) for (const i of b.indicators) {
      if (i.ind.source === 'live') expect(i.value).not.toBeNull(); else expect(i.value).toBeNull();
    }
    const ratio = v[0].indicators[0];
    expect(ratio.value).toBeGreaterThan(1); // paid costs more per expected visitor than peer
  });
  it('a manual value entered by the owner is used, with who and when', () => {
    const v = betViews(PLAN_DEFAULT, ds, s, ref, [{ id: 'e1', indicator_id: 'b2-optin', value: 0.4, by: 'APM', at: '2026-01-02T10:00:00Z' }, { id: 'e2', indicator_id: 'b2-optin', value: 0.55, by: 'APM', at: '2026-01-09T10:00:00Z' }]);
    expect(v[1].indicators.find(i => i.ind.id === 'b2-optin')).toMatchObject({ value: 0.55, entered: { by: 'APM', at: '2026-01-09T10:00:00Z' } });
  });
  it('flags: red (stop) before green (scale) before amber (change); no rule → "rule pending"', () => {
    const ind = { id: 'x', label: 'x', source: 'live' as const, rules: { scale: { op: '<=' as const, value: 2 }, change: { op: '>' as const, value: 2 }, stop: { op: '>=' as const, value: 3 } } };
    expect(flagFor(ind, 1.5).flag).toBe('green');
    expect(flagFor(ind, 2.5).flag).toBe('amber');
    expect(flagFor(ind, 3.2).flag).toBe('red');
    expect(flagFor(ind, null).flag).toBe('no-value');
    expect(flagFor({ ...ind, rules: { scale: null, change: null, stop: null } }, 1).flag).toBe('no-rule');
  });
  it('a spend change moves the bet 1 ratio (data edit → indicator)', () => {
    const more = JSON.parse(JSON.stringify(src)) as SourcePack;
    const cols = more.daily.columns; const ci = cols.indexOf('campaign_id'), si = cols.indexOf('marketing_spend_inr');
    for (const r of more.daily.rows) if (r[ci] === 'C02') r[si] = Number(r[si]) * 2;
    const ds2 = buildDataset(more), s2 = snapshot(ds2, '2025-04-20');
    const a = betViews(PLAN_DEFAULT, ds, s, ref, [])[0].indicators[0].value!, b = betViews(PLAN_DEFAULT, ds2, s2, ref, [])[0].indicators[0].value!;
    expect(b).toBeGreaterThan(a);
  });
});

describe('the plan file', () => {
  it('is valid and lists what is still pending from the hand-off', () => {
    expect(validatePlan(PLAN_DEFAULT)).toEqual([]);
    expect(PLAN_DEFAULT.label).toBe('Plan (Part 1)');
    expect(pendingFields(PLAN_DEFAULT).length).toBeGreaterThan(0);
    expect(PLAN_DEFAULT.funding).toEqual({ funded_inr: 20500, owner_weeks_funded: 8.1, owner_weeks_available: 10, owner_weeks_reserve: 1.9 });
    expect(PLAN_DEFAULT.holdout).toEqual({ share: 0.15, people: 450, detectable_points: 6 });
    expect(PLAN_DEFAULT.owners).toContain('APM');
  });
  it('validation names the broken rule', () => {
    const bad = JSON.parse(JSON.stringify(PLAN_DEFAULT));
    bad.bets[0].indicators[0].rules.stop = { op: '=>', value: '3' };
    expect(validatePlan(bad).join(' ')).toMatch(/bet1\/b1-ratio: rule "stop"/);
  });
});

describe('Rule #1: the same functions work on the 2026 file and the odd upload', () => {
  for (const [name, pack] of [['2026', () => generated()], ['odd', () => { const r = importAttendeeXlsx(readFileSync(fixture('odd-valid.xlsx'))); if (!r.ok) throw new Error('odd'); return r.pack; }]] as const) {
    it(`${name}: curve, forecast, pace, guardrails and bets compute without errors`, () => {
      const d = buildDataset(pack());
      const ref = referenceRates(d);
      const c = confirmationCurve(d);
      if (c) { expect(c.points.every(p => p.share >= 0 && p.share <= 1)).toBe(true); expect(c.points.at(-1)!.weeksOut).toBe(0); }
      for (const asOf of [d.event.history_start, d.event.event_starts_at, d.event.history_end].map(x => String(x).slice(0, 10))) {
        const sx = snapshot(d, asOf);
        const f = forecastAt(d, sx, ref ?? referenceRates(ds));
        expect(Number.isFinite(f.visitors)).toBe(true);
        const v = paceView(PLAN_DEFAULT, d, sx, ref ?? referenceRates(ds), weeklyConfirmed(d, asOf, [6, 4, 2]));
        expect(['behind base', 'between base and stretch', 'ahead of stretch', 'unknown']).toContain(v.status);
        expect(guardrails(PLAN_DEFAULT, sx, ref, f)).toHaveLength(3);
        expect(betViews(PLAN_DEFAULT, d, sx, ref, [])).toHaveLength(5);
        expect(formFunnel(d, asOf).neverOpened + formFunnel(d, asOf).started).toBe(formFunnel(d, asOf).identified);
      }
    });
  }
});

describe('persona view: data next to the plan call; contradictions are said', async () => {
  const { personaPlanRows } = await import('../personaPlan');
  it('2025: measured rates + plan calls, no contradiction with the shipped plan', () => {
    const rows = personaPlanRows(s, PLAN_DEFAULT);
    expect(rows.find(r => r.persona === 'Scrollers')).toMatchObject({ call: 'Cut and fix', visitors: 515, conflict: null });
    expect(rows.every(r => r.conflict == null)).toBe(true);
  });
  it('a plan that cuts the cheapest persona is flagged; plan spend sums the channels once every channel has one', () => {
    const plan: PlanConfig = { ...PLAN_DEFAULT, personas: PLAN_DEFAULT.personas.map(p => (p.name === 'Seekers' ? { ...p, call: 'Cut and fix' } : p)), channels: { ...PLAN_DEFAULT.channels, organic: { base_spend_inr: 9000, stretch_spend_inr: 12000 } } };
    const rows = personaPlanRows(s, plan);
    expect(rows.find(r => r.persona === 'Seekers')!.conflict).toMatch(/cheapest persona/);
    expect(rows.find(r => r.persona === 'Seekers')!.planSpend).toBe(9000);
    expect(rows.find(r => r.persona === 'Crew')!.planSpend).toBeNull();
  });
});

describe('copilot get_plan: "Why are we below base?" names the step and the channel, splits evidence from assumption, drafts a task', async () => {
  const { executeTool } = await import('../../copilot/tools');
  const { seedWorkspace } = await import('../workspace');
  it('replaying 2025 the day before the fest', () => {
    const asOf = '2025-04-11';
    const ctx = { ds, s: snapshot(ds, asOf), ws: seedWorkspace(ds, asOf), asOf, datasetLabel: 'test' };
    const r = executeTool(ctx, 'get_plan', {}) as { ok: boolean; result: any };
    expect(r.ok).toBe(true);
    expect(r.result.pace.status).toBe('behind base');
    const w = r.result.why_below_base;
    expect(w.step).toMatch(/→/);
    expect(w.campaign).toBeTruthy();
    expect(w.channel).toBeTruthy();
    expect(w.evidence.length).toBeGreaterThan(1);
    expect(w.assumptions.join(' ')).toMatch(/plan input/);
    expect(w.suggested_task).toMatchObject({ deadline: '2025-04-18' });
    const b = executeTool(ctx, 'get_bets', {}) as { ok: boolean; result: any };
    expect(b.result.bets).toHaveLength(5);
    expect(b.result.bets[1].indicators[1]).toMatchObject({ source: 'entered by owner', flag: 'Rule pending' });
  });
});

describe('forecast vs pace in visitors (the Overview chart)', async () => {
  const { visitorFactor, weeklyForecast } = await import('../pace');
  it('pace in visitors = confirmed pace × last edition show-up × (1 + walk-in ratio); the weekly forecast agrees with forecastAt before the fest', () => {
    const ref = referenceRates(ds)!;
    const k = visitorFactor(ref)!;
    expect(k).toBeCloseTo((1985 / 2500) * (1 + 125 / 1925), 10);
    const pre = snapshot(ds, '2025-03-01');
    const wf = weeklyForecast(ds, pre.asOf, [8, 6, 4], ref, pre.assumptions);
    expect(wf.map(x => x.visitors == null)).toEqual([false, false, true]); // weeks after the as-of date are not drawn
    expect(wf[1].visitors).toBe(forecastAt(ds, pre, ref).visitors); // 6 weeks out = 2025-03-01 = as-of
  });
});
