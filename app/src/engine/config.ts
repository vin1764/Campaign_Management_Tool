// ONE editable place for every policy setting and forward-looking assumption.
//
// Nothing in this file is a fact about any dataset. These are judgement calls the growth team can change
// (the workspace stores its own copy; the UI edits it). Every value is labelled in ASSUMPTION_META so the
// dashboard and the copilot can say "this is an assumption" rather than presenting it as evidence.
//
// Rule: actual numbers (counts, rates, costs, dates, campaign/channel lists, event days) are always computed
// from the active dataset. If you are tempted to put a number from the data here, it belongs in the engine instead.

export interface Thresholds {
  /** SCALE when cost per outcome <= this × blended */
  scaleCostRatio: number;
  /** STOP when cost per outcome >= this × blended */
  stopCostRatio: number;
  /** FIX when cost per outcome > this × blended */
  fixCostRatio: number;
  /** flag "inefficient spend" when cost per outcome >= this × blended */
  inefficientCostRatio: number;
  /** below this show-up rate a campaign's registrations are not treated as real demand */
  minShowRate: number;
  /** SCALE also requires at least this show-up rate (post-event) */
  goodShowRate: number;
  /** identified → registered below this is a conversion problem */
  minRegRate: number;
  /** last-window registrations vs previous window; at or below this is a momentum drop */
  momentumDrop: number;
  /** flag when budget used minus calendar elapsed exceeds this (fraction) */
  budgetOverPacePP: number;
  /** minimum identified people before a conversion flag is raised (avoid flagging noise) */
  minIdentifiedForFlag: number;
  /** minimum registrations in the previous window before a momentum flag is raised */
  minPrevRegsForMomentumFlag: number;
}

export interface Elasticity {
  /** used for any channel without its own entry — so channels never seen before still work */
  default: number;
  /** optional per-channel overrides, keyed by the channel label in the Campaigns sheet */
  byChannel: Record<string, number>;
  /** where the per-channel overrides come from — shown next to every value that uses them */
  byChannelSource: string;
}

/** A target audience group. Campaigns join a persona through their CHANNEL id (as written in the Campaigns sheet). */
export interface Persona {
  name: string;
  /** channel ids that belong to this persona; channels not listed anywhere show as "Unmapped" (never dropped) */
  channels: string[];
  /** this persona is the walk-ins (verified visitors with no registration and first touch walk_in) */
  walkIns?: boolean;
}

export interface Assumptions {
  /** share of registered people expected to turn up; used ONLY before any check-ins exist */
  expectedShowRate: number;
  /** walk-ins expected as a share of registered visitors (pre-event projection only) */
  walkinShare: number;
  /** trailing window (days) used for registration / spend run-rate */
  paceWindowDays: number;
  /** window (days) for week-on-week momentum: last N days vs the N days before */
  momentumWindowDays: number;
  /** a registration still "interested" for this many days counts as a stale leak */
  staleUnconfirmedDays: number;
  /** signal lifts: minimum people on each side before a verdict is given */
  signalMinPeople: number;
  /** signal lifts: |lift| below this many percentage points = no predictive value */
  signalNoiseFloorPP: number;
  /** pre-event intent signals used for the no-show-risk list until the data itself shows which signals predict show-up */
  defaultIntentSignals: string[];
  thresholds: Thresholds;
  /** budget simulator: outcome ∝ spend^(1/(1+e)); larger e = faster saturation */
  elasticity: Elasticity;
  /** audience personas (strategy deck) mapped onto channel ids */
  personas: Persona[];
  personaSource: string;
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  expectedShowRate: 0.72,
  walkinShare: 0.05,
  paceWindowDays: 14,
  momentumWindowDays: 7,
  staleUnconfirmedDays: 7,
  signalMinPeople: 50,
  signalNoiseFloorPP: 3,
  defaultIntentSignals: ['brochure_download', 'event_question_submitted'],
  thresholds: {
    scaleCostRatio: 0.8,
    stopCostRatio: 2.0,
    fixCostRatio: 1.3,
    inefficientCostRatio: 1.5,
    minShowRate: 0.6,
    goodShowRate: 0.75,
    minRegRate: 0.75,
    momentumDrop: -0.3,
    budgetOverPacePP: 0.10,
    minIdentifiedForFlag: 30,
    minPrevRegsForMomentumFlag: 10,
  },
  elasticity: {
    default: 0.25,
    // Assumption: bought-media channels saturate faster than peer/partner channels. Edit or clear freely;
    // a channel label not in the active data is simply unused.
    byChannel: { paid_social: 0.5, creators: 0.5 },
    byChannelSource: 'assumption (Slide 1)',
  },
  personas: [
    { name: 'Crew', channels: ['college_partners', 'community'] },
    { name: 'Plus-ones', channels: ['referrals', 'ambassadors'] },
    { name: 'Seekers', channels: ['organic'] },
    { name: 'Scrollers', channels: ['paid_social', 'creators'] },
    { name: 'Drop-ins', channels: [], walkIns: true },
  ],
  personaSource: 'assumption (Slide 1)',
};

export interface AssumptionMeta { key: string; label: string; unit: 'share' | 'days' | 'people' | 'pp' | 'ratio' | 'list' | 'map'; why: string }

/** Human-readable labels so every screen (and the copilot) can show these as assumptions, not facts. */
export const ASSUMPTION_META: AssumptionMeta[] = [
  { key: 'expectedShowRate', label: 'Expected show-up rate (pre-event only)', unit: 'share', why: 'Default 72% = 1 − 28% median no-show for free events (PheedLoop Event Data Lab #05). Replaced by the actual rate as soon as check-ins exist.' },
  { key: 'walkinShare', label: 'Walk-ins as share of registered visitors (pre-event only)', unit: 'share', why: 'Planning assumption for the projection.' },
  { key: 'paceWindowDays', label: 'Run-rate window', unit: 'days', why: 'Trailing days averaged to project registrations and spend.' },
  { key: 'momentumWindowDays', label: 'Momentum window', unit: 'days', why: 'Compare the last N days with the N days before.' },
  { key: 'staleUnconfirmedDays', label: 'Stale "interested" after', unit: 'days', why: 'Registrations unconfirmed for this long are listed as a leak.' },
  { key: 'signalMinPeople', label: 'Minimum group size for a signal verdict', unit: 'people', why: 'Below this the lift is reported but not judged.' },
  { key: 'signalNoiseFloorPP', label: 'Signal noise floor', unit: 'pp', why: 'Lifts smaller than this are treated as no predictive value.' },
  { key: 'defaultIntentSignals', label: 'Intent signals used before show-up can be measured', unit: 'list', why: 'Hypothesis only; once check-ins exist the engine uses the signals the data shows actually predict show-up.' },
  { key: 'thresholds.scaleCostRatio', label: 'SCALE if cost per outcome ≤ × blended', unit: 'ratio', why: 'Decision rule from the strategy deck.' },
  { key: 'thresholds.stopCostRatio', label: 'STOP if cost per outcome ≥ × blended', unit: 'ratio', why: 'Decision rule from the strategy deck.' },
  { key: 'thresholds.fixCostRatio', label: 'FIX if cost per outcome > × blended', unit: 'ratio', why: 'Decision rule from the strategy deck.' },
  { key: 'thresholds.inefficientCostRatio', label: 'Flag spend as inefficient at × blended', unit: 'ratio', why: 'Decision rule from the strategy deck.' },
  { key: 'thresholds.minShowRate', label: 'Show-up floor', unit: 'share', why: 'Below this, registrations are not treated as real demand.' },
  { key: 'thresholds.goodShowRate', label: 'Show-up needed to SCALE', unit: 'share', why: 'Decision rule from the strategy deck.' },
  { key: 'thresholds.minRegRate', label: 'Identified → registered floor', unit: 'share', why: 'Decision rule from the strategy deck.' },
  { key: 'thresholds.momentumDrop', label: 'Momentum drop trigger', unit: 'share', why: 'Change in registrations window-on-window.' },
  { key: 'thresholds.budgetOverPacePP', label: 'Budget over-pace tolerance', unit: 'share', why: 'Budget used minus share of campaign calendar elapsed.' },
  { key: 'thresholds.minIdentifiedForFlag', label: 'Min identified people for a conversion flag', unit: 'people', why: 'Avoid flagging tiny campaigns.' },
  { key: 'thresholds.minPrevRegsForMomentumFlag', label: 'Min registrations for a momentum flag', unit: 'people', why: 'Avoid flagging tiny campaigns.' },
  { key: 'elasticity.default', label: 'Saturation (e) for any channel without its own value', unit: 'ratio', why: 'Simulator assumption; not measured from the data.' },
  { key: 'personas', label: 'Persona ↔ channel mapping', unit: 'map', why: 'assumption (Slide 1): which audience each channel mainly reaches. Unlisted channels show as Unmapped.' },
  { key: 'elasticity.byChannel', label: 'Saturation (e) per channel', unit: 'map', why: 'assumption (Slide 1): bought media saturates faster. Editable; unknown channels use the default.' },
];

/** Fill any missing keys (e.g. from a workspace saved by an older version) with defaults. */
export function withDefaults(a?: Partial<Assumptions> | null): Assumptions {
  const d = DEFAULT_ASSUMPTIONS;
  return {
    ...d, ...(a || {}),
    defaultIntentSignals: a?.defaultIntentSignals ?? [...d.defaultIntentSignals],
    thresholds: { ...d.thresholds, ...(a?.thresholds || {}) },
    elasticity: { default: a?.elasticity?.default ?? d.elasticity.default, byChannel: { ...(a?.elasticity?.byChannel ?? d.elasticity.byChannel) },
      byChannelSource: a?.elasticity?.byChannelSource ?? d.elasticity.byChannelSource },
    personas: (a?.personas ?? d.personas).map(p => ({ ...p, channels: [...p.channels] })),
    personaSource: a?.personaSource ?? d.personaSource,
  };
}

export function elasticityFor(channel: string, A: Assumptions): { e: number; source: 'channel' | 'default'; sourceLabel: string } {
  const v = A.elasticity.byChannel[channel];
  return typeof v === 'number' && isFinite(v) ? { e: v, source: 'channel', sourceLabel: A.elasticity.byChannelSource }
    : { e: A.elasticity.default, source: 'default', sourceLabel: 'default assumption' };
}
