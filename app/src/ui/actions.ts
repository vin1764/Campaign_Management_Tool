// "Do this week" on the Overview: only actionable items, all computed from the diagnosis (presentation layer).
// 1. the most recoverable funnel step — merged across every campaign flagged for that step;
// 2. the largest leak at a different stage;
// 3. the campaign that costs the most per outcome vs the benchmark (STOP / FIX) — unless `cost: false` (the Overview's
//    money card already shows that decision, so the screen does not say it twice).
// Goal-gap and status flags are never actions. Fewer than 3 → filled with the next leaks at other stages.

import { addDays } from '../engine/data';
import { taskDraftFromFlag, taskDraftFromLeak, type BottleneckStep } from '../engine/diagnosis';
import type { Flag, Leak, Recommendation } from '../engine/insights';
import type { Snapshot } from '../engine/metrics';
import type { TaskDraft } from '../engine/workspace';
import { fmt } from './format';
import { LEAK_ACTION, STEP_ACTION } from './glossary';
import { costRatios, stepName, topStep } from './verdicts';

/** text = a plain action (≤ 60 characters); detail = one muted line: where it applies */
/** "Most in Paid Social (240) and Creator Partners (115)" — the same "where" line as Diagnose's problems */
function mostIn(byCampaign: Record<string, number> | undefined): string | null {
  const top = Object.entries(byCampaign ?? {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!top.length) return null;
  return top.length === 1 ? `All in ${top[0][0]}` : `Most in ${top[0][0]} (${fmt(top[0][1])}) and ${top[1][0]} (${fmt(top[1][1])})`;
}

export interface WeekAction { key: string; text: string; detail: string; draft: TaskDraft }

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** "Paid Social and Creator Partners: 59% reached the gate" or, for many, "Worst: Reels Ads (35%) and 3 more" — one short line */
function whereLine(camps: { name: string; rate: number | null }[], says: string): string {
  const named = camps.map(c => c.name);
  const rates = camps.map(c => c.rate).filter((x): x is number => x != null);
  const same = rates.length && rates.every(r => fmt(r, 'pct') === fmt(rates[0], 'pct'));
  if (camps.length <= 2 && (same || !rates.length)) return `${list(named)}${rates.length ? `: ${fmt(rates[0], 'pct')} ${says}` : ''}`;
  const worst = [...camps].sort((a, b) => (a.rate ?? 1) - (b.rate ?? 1))[0];
  return `Worst: ${worst.name}${worst.rate != null ? ` (${fmt(worst.rate, 'pct')} ${says})` : ''}${camps.length > 1 ? ` and ${camps.length - 1} more` : ''}`;
}
/** which campaign flag kind belongs to which funnel step */
const STEP_METRIC: Record<string, string> = { Registered: 'reg_rate', Confirmed: 'confirmed_rate', Came: 'show_up_rate' };
const STEP_FLAG: Record<string, { kind: string; rate: (c: Snapshot['campaigns'][number]) => number | null; says: string }> = {
  Came: { kind: 'show-up bottleneck', rate: c => c.showRate, says: 'reached the gate' },
  Registered: { kind: 'conversion bottleneck', rate: c => c.regRate, says: 'registered' },
};

export function weekActions(s: Snapshot, strip: BottleneckStep[], leaks: Leak[], flags: Flag[], recs: Recommendation[], me: string, opts: { cost?: boolean } = {}): WeekAction[] {
  const out: WeekAction[] = [];
  const t = topStep(strip);
  const owners = (ids: string[]) => [...new Set(ids.map(id => s.campaigns.find(c => c.campaign_id === id)?.owner_name).filter(Boolean) as string[])];

  // 1. the top recoverable step, merged across campaigns flagged for it
  // its muted line names where the people were lost (the largest leak at that step), like Diagnose does
  const stepLeak = t ? [...leaks].filter(l => l.count > 0 && l.stage === `${t.from} → ${t.to}`).sort((a, b) => b.count - a.count)[0] : undefined;
  if (t) {
    const map = STEP_FLAG[t.to];
    const fl = map ? flags.filter(f => f.kind === map.kind && f.campaign_id) : [];
    const camps = fl.map(f => s.campaigns.find(c => c.campaign_id === f.campaign_id)!).filter(Boolean);
    const plus = t.recoverable == null ? '' : `could gain +${fmt(Math.round(t.recoverable))} visitors by matching ${t.best?.campaign_name ?? 'the best channel'}`;
    if (camps.length && map) {
      const names = camps.map(c => c.campaign_name);
      const base = taskDraftFromFlag(fl[0], s, me);
      const own = owners(camps.map(c => c.campaign_id));
      out.push({
        key: `step:${t.to}`, text: STEP_ACTION[t.to] ?? `Fix ${stepName(t)}`, detail: mostIn(stepLeak?.byCampaign) ?? whereLine(camps.map(c => ({ name: c.campaign_name, rate: map.rate(c) })), map.says),
        draft: { ...base, title: STEP_ACTION[t.to] ?? `Fix ${stepName(t)}`, campaign_id: camps.length === 1 ? camps[0].campaign_id : null,
          kpi_metric: STEP_METRIC[t.to] ? { metric: STEP_METRIC[t.to], campaign_id: camps.length === 1 ? camps[0].campaign_id : null } : null, kpi_target: t.best?.rate ?? null,
          owner: own.length === 1 ? own[0] : me,
          description: `Campaigns: ${names.join(', ')}${own.length > 1 ? ` (owners: ${own.join(', ')})` : ''}. ${fl.map(f => `${f.campaign_name}: ${f.evidence}`).join(' ')} ${plus}`.trim(),
          evidence: fl.map(f => `${f.campaign_name}: ${f.evidence}`).join(' '), kpi: `${stepName(t)} rate (${names.join(', ')})` },
      });
    } else if (t.recoverable != null) {
      out.push({
        key: `step:${t.to}`, text: STEP_ACTION[t.to] ?? `Fix ${stepName(t)}`, detail: `${t.from} → ${t.to}: ${fmt(t.rate, 'pct')} get through`,
        draft: { title: STEP_ACTION[t.to] ?? `Fix ${stepName(t)}`, description: plus, campaign_id: null, owner: me, due: addDays(s.asOf, 7), status: 'todo', priority: 'P0',
          kpi: `${t.from} → ${t.to} rate`, kpi_target: t.best?.rate ?? null, evidence: plus,
          kpi_metric: STEP_METRIC[t.to] ? { metric: STEP_METRIC[t.to], campaign_id: null } : null },
      });
    }
  }

  // 2. the largest leak at a stage other than the step above (no duplicate action)
  const topStage = t ? `${t.from} → ${t.to}` : '';
  const ranked = [...leaks].filter(l => l.count > 0 && l.stage !== topStage).sort((a, b) => b.count - a.count);
  const leakAction = (l: Leak): WeekAction => {
    const title = LEAK_ACTION[l.key] ?? l.label;
    return { key: `leak:${l.key}`, text: title, detail: mostIn(l.byCampaign) ?? `${fmt(l.count)} people`, draft: { ...taskDraftFromLeak(l, s, me), title } };
  };
  if (ranked[0]) out.push(leakAction(ranked[0]));

  // 3. the campaign that costs the most per outcome vs the benchmark, if the rules say STOP or FIX
  const dec = new Map(recs.map(r => [r.campaign_id, r.decision]));
  const worst = costRatios(s).filter(r => ['STOP', 'FIX'].includes(dec.get(r.c.campaign_id) ?? '')).sort((a, b) => b.ratio - a.ratio)[0];
  if (worst && opts.cost !== false) {
    const d = dec.get(worst.c.campaign_id)!;
    const metric = s.phase === 'pre-event' ? 'cost per registration' : 'cost per visitor';
    const flag = flags.find(f => f.kind === 'inefficient spend' && f.campaign_id === worst.c.campaign_id);
    const text = d === 'STOP' ? `Stop or cut ${worst.c.campaign_name}` : `Cut the cost of ${worst.c.campaign_name}`;
    out.push({
      key: `cost:${worst.c.campaign_id}`, text, detail: `${fmt(worst.c.spend, 'inr')} spent so far${worst.c.owner_name ? ` · owner ${worst.c.owner_name}` : ''}`,
      draft: flag ? { ...taskDraftFromFlag(flag, s, me), title: text } : { title: text, description: text, campaign_id: worst.c.campaign_id, owner: worst.c.owner_name || me,
        due: addDays(s.asOf, 7), status: 'todo', priority: 'P0', kpi: metric, kpi_target: null, evidence: text },
    });
  }

  // fill to 3 with the next leaks at other stages
  for (const l of ranked.slice(1)) { if (out.length >= 3) break; if (!out.some(a => a.key === `leak:${l.key}`)) out.push(leakAction(l)); }
  return out.slice(0, 3);
}
