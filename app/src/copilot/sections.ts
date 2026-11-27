// Section-aware "Ask": every data card (and some rows) can open the copilot "about" itself. The About object
// (section + entities + as-of date) travels with the question; the router pre-fetches that section's tools, and the
// copilot shows up to 3 computed suggestions. Nothing here calls the model. Presentation + routing only.
import { bottleneckStrip } from '../engine/diagnosis';
import { diagnose, leaks, signalLifts } from '../engine/insights';
import type { Snapshot } from '../engine/metrics';
import type { Dataset } from '../engine/data';
import type { Workspace } from '../engine/workspace';
import { isOverdue } from '../state/taskFilters';
import { LEAK_NOUN } from '../engine/plain';

export type SectionId =
  | 'overview-funnel' | 'overview-money' | 'overview-actions' | 'overview-plan'
  | 'channels-chart' | 'channels-table' | 'channels-share' | 'channels-simulator'
  | 'diagnose-steps' | 'diagnose-problems' | 'diagnose-signals'
  | 'manage-tasks' | 'manage-campaigns' | 'manage-bets' | 'manage-edits';

export interface AboutEntity { kind: 'campaign' | 'problem' | 'task' | 'bet'; id: string; label: string }
export interface About { section: SectionId; entities: AboutEntity[]; asOf: string }

export const SECTIONS: Record<SectionId, { label: string; tools: string[] }> = {
  'overview-funnel': { label: 'Where we lose people', tools: ['diagnose', 'get_overview'] },
  'overview-money': { label: 'Cost per visitor by campaign', tools: ['get_campaigns'] },
  'overview-actions': { label: 'Actions', tools: ['diagnose', 'get_leaks', 'get_campaigns'] },
  'overview-plan': { label: '2026 plan and pace', tools: ['get_plan', 'diagnose'] },
  'channels-chart': { label: 'Cost vs show-up chart', tools: ['get_campaigns'] },
  'channels-table': { label: 'Campaigns and decisions', tools: ['get_campaigns'] },
  'channels-share': { label: 'Share of spend vs visitors', tools: ['get_campaigns', 'get_overview'] },
  'channels-simulator': { label: 'Budget-shift simulator', tools: ['get_campaigns'] },
  'diagnose-steps': { label: 'Where we lose people', tools: ['diagnose'] },
  'diagnose-problems': { label: 'Problems to act on', tools: ['get_leaks', 'diagnose'] },
  'diagnose-signals': { label: 'What predicts turning up', tools: ['get_signal_lifts'] },
  'manage-tasks': { label: 'Tasks', tools: ['list_tasks'] },
  'manage-campaigns': { label: 'Campaigns', tools: ['get_campaigns'] },
  'manage-bets': { label: 'Bets', tools: ['get_bets'] },
  'manage-edits': { label: 'Data edits', tools: ['get_overview'] },
};

/** "About: Problems to act on · 515 confirmed people didn't come" */
export const aboutLabel = (a: About) => `${SECTIONS[a.section].label}${a.entities.length ? ` · ${a.entities.map(e => e.label).join(', ')}` : ''}`;

/** The line sent with the question (section id + entity ids + as-of), so the model knows what "this" refers to. */
export const aboutLine = (a: About) =>
  `ABOUT section=${a.section} ("${SECTIONS[a.section].label}")${a.entities.length ? ` entities=${a.entities.map(e => `${e.kind}:${e.id} ("${e.label}")`).join('; ')}` : ''} as_of=${a.asOf}`;

/** Tools to pre-fetch for a question asked "about" a section: the section's own, then the keyword router's. */
export const sectionTools = (a: About | null | undefined): string[] => (a ? SECTIONS[a.section].tools : []);

const words = (q: string) => q.trim().split(/\s+/).length;
const short = (s: string, n = 28) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

const STEP_WORD: Record<string, string> = { Registered: 'registration', Confirmed: 'confirmation', Came: 'show-up', 'Let in': 'entry at the gate' };

/** Up to 3 computed suggestions (≤ 15 words each) for a section and its entities. Nothing is written in. */
export function suggestionsFor(a: About, ds: Dataset, s: Snapshot, ws: Workspace, me: string): string[] {
  const d = diagnose(s);
  const post = s.phase === 'post-event';
  const when = post ? 'change for the next fest' : 'do this week';
  const strip = bottleneckStrip(s);
  const top = strip.find(b => b.top);
  const byCost = d.recommendations.filter(r => r.value != null).sort((x, y) => (y.value ?? 0) - (x.value ?? 0));
  const hi = byCost[0], lo = byCost[byCost.length - 1];
  const camp = a.entities.find(e => e.kind === 'campaign');
  const c = camp ? s.campaigns.find(x => x.campaign_id === camp.id) : undefined;
  const rec = c ? d.recommendations.find(r => r.campaign_id === c.campaign_id) : undefined;
  const out: string[] = [];
  const add = (q: string | null | undefined) => { if (q && !out.includes(q) && words(q) <= 15 && !/NaN|undefined|null/.test(q)) out.push(q); };
  const DEC: Record<string, string> = { SCALE: 'Invest more', KEEP: 'Keep', FIX: 'Fix', STOP: 'Stop' };

  if (c) { // a campaign row
    add(`How is ${short(c.campaign_name)} doing on cost and show-up?`);
    if (rec) add(`Why is ${short(c.campaign_name)} marked "${DEC[rec.decision]}"?`);
    add(`What should we ${when} on ${short(c.campaign_name)}?`);
    return out.slice(0, 3);
  }
  switch (a.section) {
    case 'overview-funnel': case 'diagnose-steps':
      if (top) { const w = STEP_WORD[top.to] ?? 'this step'; add(`Why do we lose people at ${w}?`); add(`Which campaigns lose the most people at ${w}?`); if (top.best) add(`What would we gain by matching ${short(top.best.campaign_name)} at ${w}?`); }
      else add('Which funnel step loses the most people so far?');
      break;
    case 'overview-money': case 'channels-chart': case 'channels-table':
      if (hi) add(`Why does ${short(hi.campaign_name)} cost more per visitor than the others?`);
      if (hi && lo && hi !== lo) add(`What happens if we move ₹10,000 from ${short(hi.campaign_name)} to ${short(lo.campaign_name)}?`);
      add(d.recommendations.some(r => r.decision === 'SCALE') ? 'Which campaigns should we invest more in, and why?' : 'Which campaigns should we fix first?');
      break;
    case 'overview-actions':
      add(`What should we ${when} first, and who owns it?`);
      if (top) add(`How would we know the ${STEP_WORD[top.to] ?? 'top'} fix worked?`);
      add('Turn the top action into a task for its owner.');
      break;
    case 'overview-plan':
      add('Why are we below base?');
      add('What would bring us back on the base pace?');
      add('Which plan guardrail is closest to breaking?');
      break;
    case 'channels-share':
      add('Which campaign takes a bigger share of spend than of visitors?');
      add('Where should spend move to bring more visitors?');
      break;
    case 'channels-simulator':
      if (hi && lo && hi !== lo) add(`If we move ₹10,000 from ${short(hi.campaign_name)} to ${short(lo.campaign_name)}, what changes?`);
      add('How is the budget-shift estimate calculated?');
      break;
    case 'diagnose-problems': {
      const p = a.entities.find(e => e.kind === 'problem');
      const key = p?.id.replace(/^leak:/, '') ?? '';
      const noun = LEAK_NOUN[key];
      if (noun) { add(`What explains ${noun}?`); add(`Which campaign has the most ${noun}?`); add(`What should we ${when} about ${noun}?`); }
      else if (p) { add(`Why is "${short(p.label, 40)}" a problem?`); add(`What should we ${when} about it?`); }
      else { const l = leaks(ds, s.asOf, s.assumptions).filter(x => x.count > 0).sort((x, y) => y.count - x.count)[0]; add('Which problem should we fix first, and why?'); if (l && LEAK_NOUN[l.key]) add(`What explains ${LEAK_NOUN[l.key]}?`); }
      break;
    }
    case 'diagnose-signals': {
      const lifts = signalLifts(ds, s.asOf, s.assumptions).filter(l => l.verdict === 'predicts show-up');
      add('Which signals before the fest predict who comes?');
      if (lifts[0]) add(`Does "${short(lifts[0].signal.toLowerCase())}" really predict turning up?`);
      add('Who should get a reminder before the fest?');
      break;
    }
    case 'manage-tasks': {
      const overdue = ws.tasks.filter(t => isOverdue(t, s.asOf)).length;
      if (overdue) add('Which tasks are overdue, and who owns them?');
      add(`What should ${short(me, 24)} work on first?`);
      add('Which open tasks have no KPI target yet?');
      break;
    }
    case 'manage-campaigns': add('Which campaigns are off their planned budget?'); add('Who owns the campaigns that need fixing?'); break;
    case 'manage-bets': {
      const first = (ws.bets ?? [])[0];
      const b = a.entities.find(e => e.kind === 'bet') ?? (first ? { kind: 'bet' as const, id: first.id, label: first.name } : undefined);
      if (b) add(`Is "${short(b.label, 32)}" on track against its thresholds?`);
      add('Which bets are running, and what do they suggest?');
      break;
    }
    case 'manage-edits': add('What changed on the dashboard after my data edits?'); add('Which edits change the visitor count?'); break;
  }
  return out.slice(0, 3);
}
