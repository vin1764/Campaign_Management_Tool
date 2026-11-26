// Plain-language action titles (≤ 60 characters) for tasks, shared by the engine (sample tasks, task drafts) and the UI.
// The evidence (counts, rates, campaign) lives in the task's fields and drawer, never in the title.
export const LEAK_ACTION: Record<string, string> = {
  confirmed_no_show: 'Send turn-up reminders to confirmed people', form_abandon: 'Chase people who never finished registering',
  waitlist_stuck: 'Move waitlisted people to confirmed', interested_stale: 'Nudge registrants to confirm their spot',
  cancelled: 'Win back people who cancelled', gate_failure: 'Fix entry problems at the gate',
  no_intent_confirmed: 'Re-engage confirmed people who show no signal',
};
export const decisionTaskTitle = (decision: string, campaign: string) =>
  decision === 'STOP' ? `Stop or cut ${campaign}` : decision === 'SCALE' ? `Invest more in ${campaign}` : decision === 'FIX' ? `Fix ${campaign}` : `Review ${campaign}`;
