// Copilot tools for the PLAN layer (Part 1): get_plan (tiers, pace, guardrails, why below base) and get_bets
// (indicators, values, flags, rules). Plan values are labelled as plan inputs; everything else is measured.
import type { JSONSchema } from './args';
import type { ToolContext, ToolDef } from './tools';
import { addDays } from '../engine/data';
import { bottleneckStrip } from '../engine/diagnosis';
import { isFinished, referenceRates, weeklyConfirmed, type ReferenceRates } from '../engine/pace';
import type { PlanCtx } from '../engine/taskKpi';
import { betViews, FLAG_WORD, guardrails, paceView, pendingFields, PLAN_DEFAULT, ruleText, tierRows } from '../engine/plan';

const NO_ARGS: JSONSchema = { type: 'object', properties: {}, additionalProperties: false };
const r2 = (x: number | null | undefined, d = 4) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
const money = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? null : Math.round(x));

/** reference edition: what the app passes, else the active data if it has finished */
const refOf = (ctx: ToolContext): ReferenceRates | null => (ctx.ref !== undefined ? ctx.ref : isFinished(ctx.ds) ? referenceRates(ctx.ds, ctx.ws.assumptions) : null);
const planOf = (ctx: ToolContext) => ctx.ws.plan ?? PLAN_DEFAULT;
/** what bet-indicator task KPIs need */
export const planCtxOf = (ctx: ToolContext): PlanCtx => ({ plan: planOf(ctx), ref: refOf(ctx), entries: ctx.ws.betEntries ?? [] });

export const PLAN_TOOLS: ToolDef[] = [
  {
    name: 'get_plan',
    description: 'The 2026 plan (Part 1) against the data: tiers (last edition actual → Base → Expected → Stretch → Ceiling), pace of confirmed people vs the base and stretch pace lines, the visitor forecast (confirmed × each channel\'s show-up + walk-ins), guardrails (busiest day vs cap, spend vs plan, ₹ per visitor), the plan flag and its action, and — when behind base — why: the funnel step and the channel losing the most people, split into evidence (measured) and assumptions (plan inputs, reference edition). Values marked plan are team inputs, not data; "pending" means the Part 1 hand-off value is not in the plan file yet.',
    parameters: NO_ARGS,
    run: ctx => {
      const { ds, s } = ctx;
      const plan = planOf(ctx), ref = refOf(ctx);
      const v = paceView(plan, ds, s, ref, weeklyConfirmed(ds, s.asOf, [12, 10, 8, 6, 4, 2, 0]));
      const g = guardrails(plan, s, ref, v.forecast);
      let why: Record<string, unknown> | null = null;
      if (v.status === 'behind base' && v.baseNow != null) {
        // which step before "confirmed" loses the most people, and which channel loses the most there
        const steps = bottleneckStrip(s).filter(x => x.to === 'Registered' || x.to === 'Confirmed');
        const key: Record<string, ['identified' | 'registered', 'registered' | 'confirmed']> = { Registered: ['identified', 'registered'], Confirmed: ['registered', 'confirmed'] };
        const lost = steps.map(st => {
          const [a, b] = key[st.to];
          const byCampaign = s.campaigns.map(c => ({ campaign: c.campaign_name, channel: String(c.channel), owner: c.owner_name, lost: c.funnel[a] - c.funnel[b], entering: c.funnel[a], rate: c.funnel[a] ? c.funnel[b] / c.funnel[a] : null })).sort((x, y) => y.lost - x.lost);
          return { step: `${st.from} → ${st.to}`, lost_people: st.entering - st.exiting, rate: r2(st.rate), best_campaign: st.best?.campaign_name ?? null, best_rate: r2(st.best?.rate), worst: byCampaign[0] };
        }).sort((a, b) => b.lost_people - a.lost_people);
        const top = lost[0];
        why = {
          gap_confirmed: v.baseNow - v.actual,
          step: top?.step ?? null, channel: top?.worst.channel ?? null, campaign: top?.worst.campaign ?? null,
          evidence: [
            `${v.actual} confirmed at ${s.asOf} (data).`,
            ...lost.map(l => `${l.step}: ${l.lost_people} people lost (rate ${l.rate == null ? 'n/a' : `${Math.round(l.rate * 100)}%`}); most at ${l.worst.campaign} (${l.worst.lost} of ${l.worst.entering}).`),
          ],
          assumptions: [
            `Base target ${plan.targets.confirmed.base} confirmed (plan input, Part 1).`,
            `Pace shape = ${v.edition || 'reference edition'}'s confirmation curve: base pace now ${v.baseNow} (assumes this year confirms on last year's timing).`,
            `Forecast uses ${v.forecast.basis}.`,
          ],
          suggested_task: top ? { title: `Close the ${top.step.split(' → ')[1].toLowerCase()} gap at ${top.worst.campaign}`, owner: top.worst.owner || 'Growth lead', deadline: addDays(s.asOf, 7), campaign: top.worst.campaign, kpi: top.step.endsWith('Confirmed') ? 'Registered → confirmed rate' : 'Gave details → registered rate' } : null,
        };
      }
      return {
        label: plan.label, plan_complete: plan.complete, pending_from_handoff: pendingFields(plan).slice(0, 12), pending_count: pendingFields(plan).length,
        note: 'Targets, tiers, guardrail limits and pace rules are PLAN inputs (Part 1). Actuals, forecast and the pace position are measured from the data.',
        reference_edition: ref?.edition ?? null,
        tiers: tierRows(plan, ref).map(t => ({ tier: t.name, visitors: t.visitors, vs_last_edition: t.vs2025, cost_per_visitor_inr: money(t.costPerVisitor), source: t.source, pending: t.pending })),
        targets_confirmed: plan.targets.confirmed,
        pace: v.available ? {
          status: v.status, days_out: v.daysOut, confirmed_now: v.actual, base_pace_now: v.baseNow, stretch_pace_now: v.stretchNow,
          flag: v.flag ? { text: v.flag.text, action: v.flag.action, source: 'plan rule' } : null,
          weekly: v.weeks.filter(w => [12, 10, 8, 6, 4, 2, 0].includes(w.weeksOut)).map(w => ({ weeks_out: w.weeksOut, curve_share: r2(w.share), base_pace: w.base, stretch_pace: w.stretch, confirmed: w.actual })),
        } : { status: 'unknown', reason: v.reason },
        forecast: { visitors: v.forecast.visitors, confirmed: v.forecast.confirmed, walk_ins: v.forecast.walkIns, walk_ins_basis: v.forecast.walkInsBasis, basis: v.forecast.basis,
          by_channel: v.forecast.byChannel.map(c => ({ channel: c.channel, confirmed: c.confirmed, show_up: r2(c.showUp), show_up_basis: c.showUpBasis, expected_visitors: Math.round(c.expectedVisitors), spend_inr: money(c.spend), cost_per_expected_visitor_inr: money(c.costPerExpectedVisitor) })) },
        guardrails: g.map(x => ({ guardrail: x.label, value: x.id === 'spend' ? r2(x.value) : money(x.value), limit: x.limit, ok: x.ok, estimate: x.estimate, detail: x.detail })),
        why_below_base: why,
      };
    },
  },
  {
    name: 'get_bets',
    description: 'The five 2026 bets (Part 1 plan) with each indicator: live (from the data) or manual (entered by the owner, with who and when), its value now, its flag (Scale = green, Change = amber, Stop = red, or rule pending), the rule text and the action. Also funded totals, holdout note and the "Not doing" list. Rules are plan inputs; values of live indicators are measured.',
    parameters: NO_ARGS,
    run: ctx => {
      const { ds, s, ws } = ctx;
      const plan = planOf(ctx), ref = refOf(ctx);
      const views = betViews(plan, ds, s, ref, ws.betEntries ?? []);
      return {
        label: plan.label, as_of: s.asOf,
        funding: plan.funding, holdout: plan.holdout,
        bets: views.map(({ bet, indicators }) => ({
          id: bet.id, name: bet.name, name_pending: !!bet.name_pending, call: bet.call, owner: bet.owner, fix_ids: bet.fix_ids, budget_inr: bet.budget_inr, owner_weeks: bet.owner_weeks, timing: bet.timing,
          expected_extra_visitors: bet.expected_extra_visitors, main_risk: bet.main_risk, holdout: bet.holdout,
          indicators: indicators.map(i => ({
            id: i.ind.id, indicator: i.ind.label, source: i.ind.source === 'live' ? 'live from the data' : 'entered by owner', value: i.unit === 'inr' ? money(i.value) : r2(i.value), unit: i.unit,
            entered: i.entered ?? null, flag: FLAG_WORD[i.flag], colour: i.flag,
            rule: i.rule && i.ruleKind ? ruleText(i.ruleKind, i.rule, i.unit) : null, action: i.rule?.action ?? null,
            rules: (['scale', 'change', 'stop'] as const).map(k => (i.ind.rules[k] ? ruleText(k, i.ind.rules[k]!, i.unit) : null)).filter(Boolean),
            breakdown: i.breakdown?.map(b => ({ channel: b.label, cost_per_expected_visitor_inr: money(b.value) })), note: i.note ?? null,
          })),
        })),
        not_doing: plan.not_doing,
      };
    },
  },
];
