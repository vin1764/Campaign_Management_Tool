// TEST-ONLY scripted stand-in for Gemini, used by scripts/browser-check.mjs through Playwright request interception.
// The app itself has no way to use it. Like the real model it must call tools first, and every number in its answers
// is copied from the tool results it receives in the request — it never computes or invents a number.

const userText = c => c.role === 'user' && c.parts.some(p => typeof p.text === 'string');
const pct = x => `${(x * 100).toFixed(1)}%`;
const worst = r => r.get_campaigns.campaigns.filter(c => c.show_up_rate != null).sort((a, b) => a.show_up_rate - b.show_up_rate)[0];

const PLANS = [
  { // the show-up problem: diagnosis with evidence vs assumption + recommendation
    match: /show-?up|showing up|no-?show/i,
    tools: [['get_campaigns'], ['diagnose']],
    answer: r => {
      const w = worst(r), b = r.get_campaigns.campaigns.filter(c => c.show_up_rate != null).sort((a, b) => b.show_up_rate - a.show_up_rate)[0];
      return [`**${w.name}** has the weakest show-up.`, '', 'From the data:',
        `- ${w.name}: show-up ${pct(w.show_up_rate)} (${w.registered.toLocaleString('en-IN')} registered, ${w.verified_visitors.toLocaleString('en-IN')} verified visitors); decision **${w.decision}**.`,
        `- Best show-up: ${b.name} at ${pct(b.show_up_rate)}.`,
        `- Step to fix first: ${r.diagnose.bottleneck.find(x => x.top)?.step ?? "n/a"} (up to +${r.diagnose.bottleneck.find(x => x.top)?.recoverable_visitors ?? "n/a"} visitors, upper bound).`,
        'Assumption:', '- The decision thresholds behind SCALE/FIX/STOP are editable assumptions (Settings).',
        `Recommendation: this week, ${w.owner} should re-confirm ${w.name} registrants with a personal reminder from their acquirer; measure show-up for this campaign.`].join('\n');
    },
  },
  { // turn it into a task: PROPOSE only
    match: /task/i,
    tools: [['get_campaigns'], ['propose_task', (r, ctx) => {
      const w = worst(r);
      const d = new Date(`${ctx.asOf}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 7);
      return { title: `Re-confirm ${w.name} registrants before the next event day`, owner: w.owner, deadline: d.toISOString().slice(0, 10), campaign: w.id, kpi: `${w.name} show-up rate`, rationale: `Show-up ${pct(w.show_up_rate)} is the lowest of all campaigns (decision ${w.decision}).` };
    }]],
    answer: r => `I proposed a task for ${r.propose_task.proposal.owner}: “${r.propose_task.proposal.title}”, due ${r.propose_task.proposal.deadline}. It is waiting for you to Confirm or Dismiss it in the card — nothing has been created yet.`,
  },
  { // follow-up: how many never came (uses calculate on tool values)
    match: /never came|didn.t come|how many of (its|their)/i,
    tools: [['get_campaigns'], ['calculate', r => { const w = worst(r); return { expression: `${w.registered} - ${w.registered} * ${w.show_up_rate}` }; }]],
    answer: r => { const w = worst(r); return `From the data: of ${w.registered.toLocaleString('en-IN')} people registered through ${w.name}, about ${Math.round(r.calculate.result).toLocaleString('en-IN')} never came (show-up ${pct(w.show_up_rate)}).`; },
  },
  { // a question the data cannot answer
    match: /why did .*cancel|ticket price|age group|capacity/i,
    tools: [['get_schema']],
    answer: r => { const m = r.get_schema.not_in_data.map(x => x.concept); return `The data cannot answer that: it does not contain ${m[0]}. Fields that would answer it are missing (${m.slice(0, 3).join('; ')}). To answer it, add a one-question cancellation reason to the cancel flow.`; },
  },
  { // simple lookup
    match: /verified visitors|how many visitors/i,
    tools: [['get_overview']],
    answer: r => `From the data: ${r.get_overview.totals.verified_visitors.toLocaleString('en-IN')} verified visitors as of ${r.get_overview.as_of}; goal ${r.get_overview.targets_in_force ? r.get_overview.targets_in_force.visitor_goal.toLocaleString('en-IN') : 'n/a'}.`,
  },
];

export function fakeModel(body) {
  const contents = body.contents;
  const lastQ = [...contents].reverse().find(userText);
  const full = lastQ.parts.find(p => typeof p.text === 'string').text;
  // the app may pre-fetch tool results into the question message; like the real model, use them as tool results
  const [q, pre] = full.split('\n\nPRE-FETCHED TOOL RESULTS');
  const asOf = (/Selected as-of date: (\d{4}-\d{2}-\d{2})/.exec(body.context ?? '') ?? [])[1];
  const after = contents.slice(contents.lastIndexOf(lastQ) + 1);
  const results = {};
  if (pre) for (const m of pre.matchAll(/^(\w+): (\{.*\})$/gm)) results[m[1]] = JSON.parse(m[2]);
  for (const c of after) for (const p of c.parts) if (p.functionResponse) results[p.functionResponse.name] = p.functionResponse.response.result;
  const plan = PLANS.find(p => p.match.test(q));
  if (!plan) return { role: 'model', parts: [{ text: 'I can only answer from the tools; please ask about this dataset.' }] };
  const next = plan.tools.find(([name]) => !(name in results));
  if (next) {
    const [name, argsFn] = next;
    return { role: 'model', parts: [{ functionCall: { id: `fake-${name}`, name, args: argsFn ? argsFn(results, { asOf }) : {} }, thoughtSignature: 'fake-signature' }] };
  }
  return { role: 'model', parts: [{ text: plan.answer(results, { asOf }) }] };
}
