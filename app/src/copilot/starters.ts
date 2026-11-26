// Starter questions generated from the CURRENT diagnosis (names come from the data; no numbers are fixed in them).
import { diagnose, leaks } from '../engine/insights';
import type { Dataset } from '../engine/data';
import type { Snapshot } from '../engine/metrics';

export function starterQuestions(ds: Dataset, s: Snapshot): string[] {
  const out: string[] = [];
  const d = diagnose(s);
  // before / during the fest: act this week; after it: change something for the next fest
  const when = s.phase === 'post-event' ? 'change for the next fest' : 'do this week';
  if (s.targets) out.push(s.phase === 'pre-event' ? 'Are we on track to hit the visitor goal by the fest? What daily pace do we need?' : 'Did we hit the visitor goal? Where did the gap come from?');
  const show = d.flags.find(f => f.kind === 'show-up bottleneck');
  if (show) out.push(`Why is the turn-up rate low for ${show.campaign_name}, and what should we ${when}?`);
  else if (s.phase === 'pre-event') out.push('Which registrants are at risk of not coming?');
  const top = leaks(ds, s.asOf, s.assumptions).filter(l => l.count > 0).sort((a, b) => b.count - a.count)[0];
  if (top) out.push(`Where do we lose the most people, and what should we ${when} about "${top.label.toLowerCase()}"?`);
  const stop = d.recommendations.find(r => r.decision === 'STOP'), scale = d.recommendations.find(r => r.decision === 'SCALE');
  if (stop && scale) out.push(`What happens if we move budget from ${stop.campaign_name} to ${scale.campaign_name}?`);
  out.push('Why did students cancel their registrations?');
  return out.slice(0, 5);
}
