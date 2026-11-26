// Plain-language glossary: the words every screen, verdict, chart title and the copilot use. The precise definition
// stays in the tooltip (TIP) and in the README glossary. Presentation only: no definition or number changes.

export const WORD = {
  identified: 'Gave contact details',
  registered: 'Registered',
  confirmed: 'Confirmed their spot',
  came: 'Came to the fest',
  letIn: 'Let in (ticket verified)',
  visitors: 'Visitors',
  walkIns: 'Walk-ins (came without registering)',
  otherVisitors: 'Other visitors',
  couldGain: 'Could gain',
  estimate: 'est.',
  leaks: 'Where we lose people',
  turnUp: 'Turn-up rate',
  benchmarkPost: 'Average cost per visitor across paid campaigns',
  benchmarkPre: 'Average cost per registration across paid campaigns',
  dataUpTo: 'Data up to',
} as const;

export const TIP = {
  identified: 'Identified by a campaign (gave contact details on or before the date). Walk-ins are counted separately.',
  confirmed: 'Registration status "confirmed" at the date.',
  came: 'Confirmed and at least one check-in record (admitted, denied or pending) — reached the gate.',
  letIn: 'Confirmed, admitted and verified at the gate.',
  visitors: 'Distinct external people with an admitted + verified check-in on or before the date (verified visitors).',
  turnUp: 'Registrants who came and were let in ÷ registrations (show-up rate).',
  couldGain: 'Extra visitors if this step converted as well as our best channel (with at least the minimum number of people): people entering × gap × conversion from here to let in. An estimate; the steps can\'t be added up.',
  estimate: 'Estimate based on an editable assumption',
  benchmark: 'Net spend of campaigns with spend ÷ the visitors (or registrations) they brought; walk-ins excluded. Decisions compare each campaign with it.',
  nested: 'Each step counts only people who also passed the step before (from Confirmed down).',
} as const;

export const DECISION_LABEL: Record<string, string> = { SCALE: 'Invest more', KEEP: 'Keep', FIX: 'Fix', STOP: 'Stop' };
export const decisionLabel = (d: string | undefined | null) => (d ? DECISION_LABEL[d] ?? d : '');
export const PHASE_LABEL = { 'pre-event': 'Before the fest', 'event-days': 'During the fest', 'post-event': 'After the fest' } as const;

/** Plain step names (engine stage → label). */
export const STAGE_LABEL: Record<string, string> = {
  Identified: 'Gave details', Registered: 'Registered', Confirmed: 'Confirmed', 'Reached the gate': 'Came', Admitted: 'Let in',
};
/** Flag kinds and signal verdicts in plain words. */
export const KIND_LABEL: Record<string, string> = { 'show-up bottleneck': 'turn-up', 'conversion bottleneck': 'registration', 'inefficient spend': 'cost', 'goal gap': 'goal', 'budget pacing': 'budget', momentum: 'momentum' };
export const VERDICT_LABEL: Record<string, string> = { 'predicts show-up': 'predicts who comes', 'no predictive value': 'no difference', 'too few people to judge': 'too few people to judge', 'insufficient data': 'not enough data', 'not testable': 'not testable' };

export const FUNNEL_SUB = 'Highlighted = the step where matching our best channel would add the most visitors. Not the same as the most people lost.';

/** Plain action titles (≤ 60 characters) for tasks and the Overview actions, by funnel step or leak. */
export const STEP_ACTION: Record<string, string> = {
  Registered: 'Send registration reminders to people who gave details', Confirmed: 'Ask registrants to confirm their spot',
  Came: 'Send turn-up reminders to confirmed people', 'Let in': 'Fix entry problems at the gate',
};
export const LEAK_ACTION: Record<string, string> = {
  confirmed_no_show: 'Send turn-up reminders to confirmed people', form_abandon: 'Chase people who never finished registering',
  waitlist_stuck: 'Move waitlisted people to confirmed', interested_stale: 'Nudge registrants to confirm their spot',
  cancelled: 'Win back people who cancelled', gate_failure: 'Fix entry problems at the gate',
  no_intent_confirmed: 'Re-engage confirmed people who show no signal',
};
