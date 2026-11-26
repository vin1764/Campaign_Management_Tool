// "Do this week" on the Overview: only actionable items, all computed from the diagnosis (presentation layer).
// 1. the most recoverable funnel step — merged across every campaign flagged for that step;
// 2. the largest leak at a different stage;
// 3. the campaign that costs the most per outcome vs the benchmark (STOP / FIX).
// Goal-gap and status flags are never actions. Fewer than 3 → filled with the next leaks at other stages.

import { addDays } from '../engine/data';
import { taskDraftFromFlag, taskDraftFromLeak, type BottleneckStep } from '../engine/diagnosis';
import type { Flag, Leak, Recommendation } from '../engine/insights';
import type { Snapshot } from '../engine/metrics';
import type { TaskDraft } from '../engine/workspace';
import { fmt } from './format';
import { costRatios, stepName, topStep } from './verdicts';

export interface WeekAction { key: string; text: string; detail: string; draft: TaskDraft }

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const range = (xs: number[]) => { const a = Math.min(...xs), b = Math.max(...xs); return fmt(a, 'pct') === fmt(b, 'pct') ? fmt(a, 'pct') : `${fmt(a, 'pct')}–${fmt(b, 'pct')}`; };
/** which campaign flag kind belongs to which funnel step */
const STEP_FLAG: Record<string, { kind: string; rate: (c: Snapshot['campaigns'][number]) => number | null; says: string }> = {
  'Reached the gate': { kind: 'show-up bottleneck', rate: c => c.showRate, says: 'of registrants came' },
  Registered: { kind: 'conversion bottleneck', rate: c => c.regRate, says: 'of identified people registered' },
};

export function weekActions(s: Snapshot, strip: BottleneckStep[], leaks: Leak[], flags: Flag[], recs: Recommendation[], me: string): WeekAction[] {
  const out: WeekAction[] = [];
  const t = topStep(strip);
  const owners = (ids: string[]) => [...new Set(ids.map(id => s.campaigns.find(c => c.campaign_id === id)?.owner_name).filter(Boolean) as string[])];

  // 1. the top recoverable step, merged across campaigns flagged for it
  if (t) {
    const map = STEP_FLAG[t.to];
    const fl = map ? flags.filter(f => f.kind === map.kind && f.campaign_id) : [];
    const camps = fl.map(f => s.campaigns.find(c => c.campaign_id === f.campaign_id)!).filter(Boolean);
    const plus = t.recoverable == null ? '' : `up to +${fmt(Math.round(t.recoverable))} visitors if ${stepName(t)} matched ${t.best?.campaign_name ?? 'the best campaign'} (upper bound, assumption)`;
    if (camps.length && map) {
      const names = camps.map(c => c.campaign_name);
      const rates = camps.map(map.rate).filter((x): x is number => x != null);
      const base = taskDraftFromFlag(fl[0], s, me);
      const own = owners(camps.map(c => c.campaign_id));
      out.push({
        key: `step:${t.to}`, text: `Fix ${stepName(t)} on ${list(names)}: ${rates.length ? `${range(rates)} ${map.says}` : 'flagged'}`, detail: plus,
        draft: { ...base, title: `Fix ${stepName(t)} on ${list(names)}`, campaign_id: camps.length === 1 ? camps[0].campaign_id : null,
          owner: own.length === 1 ? own[0] : me,
          description: `Campaigns: ${names.join(', ')}${own.length > 1 ? ` (owners: ${own.join(', ')})` : ''}. ${fl.map(f => `${f.campaign_name}: ${f.evidence}`).join(' ')} ${plus}`.trim(),
          evidence: fl.map(f => `${f.campaign_name}: ${f.evidence}`).join(' '), kpi: `${stepName(t)} rate (${names.join(', ')})` },
      });
    } else if (t.recoverable != null) {
      out.push({
        key: `step:${t.to}`, text: `Fix ${stepName(t)}: ${t.from} → ${t.to} converts ${fmt(t.rate, 'pct')}`, detail: plus,
        draft: { title: `Fix ${stepName(t)} (${t.from} → ${t.to})`, description: plus, campaign_id: null, owner: me, due: addDays(s.asOf, 7), status: 'todo', priority: 'P0',
          kpi: `${t.from} → ${t.to} rate`, kpi_target: t.best?.rate ?? null, evidence: plus },
      });
    }
  }

  // 2. the largest leak at a stage other than the step above (no duplicate action)
  const topStage = t ? `${t.from} → ${t.to}` : '';
  const ranked = [...leaks].filter(l => l.count > 0 && l.stage !== topStage).sort((a, b) => b.count - a.count);
  const leakAction = (l: Leak): WeekAction => ({ key: `leak:${l.key}`, text: `${l.label}: ${fmt(l.count)} people`, detail: l.suggestedAction, draft: taskDraftFromLeak(l, s, me) });
  if (ranked[0]) out.push(leakAction(ranked[0]));

  // 3. the campaign that costs the most per outcome vs the benchmark, if the rules say STOP or FIX
  const dec = new Map(recs.map(r => [r.campaign_id, r.decision]));
  const worst = costRatios(s).filter(r => ['STOP', 'FIX'].includes(dec.get(r.c.campaign_id) ?? '')).sort((a, b) => b.ratio - a.ratio)[0];
  if (worst) {
    const d = dec.get(worst.c.campaign_id)!;
    const metric = s.phase === 'pre-event' ? 'cost per registration' : 'cost per verified visitor';
    const flag = flags.find(f => f.kind === 'inefficient spend' && f.campaign_id === worst.c.campaign_id);
    const text = `${d === 'STOP' ? 'Stop or cut' : 'Fix'} ${worst.c.campaign_name}: ${metric} ${fmt(worst.cost, 'inr')}, ${worst.ratio.toFixed(1)}× the benchmark`;
    out.push({
      key: `cost:${worst.c.campaign_id}`, text, detail: `Decision ${d} under the current rules (thresholds are assumptions).`,
      draft: flag ? { ...taskDraftFromFlag(flag, s, me), title: text } : { title: text, description: text, campaign_id: worst.c.campaign_id, owner: worst.c.owner_name || me,
        due: addDays(s.asOf, 7), status: 'todo', priority: 'P0', kpi: metric, kpi_target: null, evidence: text },
    });
  }

  // fill to 3 with the next leaks at other stages
  for (const l of ranked.slice(1)) { if (out.length >= 3) break; if (!out.some(a => a.key === `leak:${l.key}`)) out.push(leakAction(l)); }
  return out.slice(0, 3);
}
