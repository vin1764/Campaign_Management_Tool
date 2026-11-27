// Zero-cost first step: pick the tools a question obviously needs, by keywords, and run them HERE before the first
// model call. Their results go to the model as pre-fetched tool results, so a typical question needs one model call
// instead of two to four. If the router misses, the model still calls tools itself. The free tier is limited by
// requests per day, so a local router saves more than a "cheap" model planning round would.

const RULES: { tool: string; pattern: RegExp }[] = [
  { tool: 'get_schema', pattern: /\b(why|reason|price|ticket|age|gender|demograph|capacity|feedback|satisf|creative|competitor|weather|location|city)\b/i },
  { tool: 'list_tasks', pattern: /\btasks?\b|overdue|to-?do/i },
  { tool: 'get_bets', pattern: /\bbets?\b|experiment|indicator|flag/i },
  { tool: 'get_plan', pattern: /\bplan\b|\bbase\b|stretch|\bpace\b|tier|guardrail|forecast|\bcap\b/i },
  { tool: 'list_decisions', pattern: /decision log|decisions? (we|i|you) (applied|made|took)|applied|undo/i },
  { tool: 'get_signal_lifts', pattern: /signal|predict|why\b.*\b(show|come|came|attend|turn(ed)? up)|why\b.*\bno.?show/i },
  { tool: 'get_leaks', pattern: /leak|waitlist|never finish|unconfirmed|cancel+ed|losing|lost|drop.?off/i },
  { tool: 'diagnose', pattern: /bottleneck|fix first|funnel step|diagnos|losing|lost|flags?\b|why\b|problem|worst/i },
  { tool: 'get_campaigns', pattern: /campaign|channel|cheap|expensive|cost per|show.?up|stop|scale|cut|owner|benchmark|share of|biggest spend|which .* (best|worst)|its\b/i },
  { tool: 'get_overview', pattern: /visitor|registr|spend|budget|target|goal|walk.?in|pace|on track|identified|confirmed|overall|total|how many|first event day|benchmark/i },
];

/** Tools to pre-fetch for a question (at most `max`, in a stable order). Only tools that need no arguments. */
/** "what is this / how do I use this / what can you do": answered in plain words, no tools to pre-fetch. */
export const isHelpQuestion = (q: string) => /^\s*(what (is|does) (this|the growth center|growth center|the copilot|this app)|how (do|can|should) i (use|start)|what can (you|i|the copilot) (do|ask)|who are you|help\b|what are you)/i.test(q);

export function routeQuestion(question: string, max = 3): string[] {
  if (isHelpQuestion(question)) return [];
  const out: string[] = [];
  for (const r of RULES) if (r.pattern.test(question) && !out.includes(r.tool)) out.push(r.tool);
  return out.slice(0, max);
}

export const PREFETCH_HEADER = 'PRE-FETCHED TOOL RESULTS';
