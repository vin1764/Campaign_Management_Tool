// Plain-language action titles (≤ 60 characters) for tasks, shared by the engine (sample tasks, task drafts) and the UI.
// The evidence (counts, rates, campaign) lives in the task's fields and drawer, never in the title.
export const LEAK_ACTION: Record<string, string> = {
  confirmed_no_show: 'Send show-up reminders to confirmed people', form_abandon: 'Chase people who never finished registering',
  waitlist_stuck: 'Move waitlisted people to confirmed', interested_stale: 'Nudge registrants to confirm their spot',
  cancelled: 'Win back people who cancelled', gate_failure: 'Fix entry problems at the gate',
  no_intent_confirmed: 'Re-engage confirmed people who show no signal',
};
/** a decision task's title; the campaign is the task's own field (shown as its second line), so it is not repeated */
// no numbers in the title: they were true on the planning date and would contradict the screens later
export const decisionTaskTitle = (decision: string) =>
  decision === 'STOP' ? 'Stop or cut spend that brings few visitors' : decision === 'SCALE' ? 'Invest more where visitors come cheaply'
    : decision === 'FIX' ? 'Fix what holds this campaign back' : 'Review the decision';
/** short nouns for leaks ("275 unfinished registrations") */
export const LEAK_NOUN: Record<string, string> = {
  confirmed_no_show: 'confirmed people not coming', form_abandon: 'unfinished registrations', waitlist_stuck: 'people stuck on the waitlist',
  interested_stale: 'registrants who never confirmed', cancelled: 'cancellations', gate_failure: 'people not let in at the gate',
  no_intent_confirmed: 'confirmed people showing no signal',
};
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2025-04-11" → "11 Apr" */
export const dayMonth = (d: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d); return m ? `${Number(m[3])} ${MONTH[Number(m[2]) - 1]}` : d; };
