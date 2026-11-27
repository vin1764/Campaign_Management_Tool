// Persona view: measured persona rates (engine) side by side with the plan's spend, base visitors and call (plan).
// Where the data contradicts the call (the plan cuts the cheapest persona, or doubles down on the most expensive),
// the row says so — the plan is never silently treated as fact.
import type { Snapshot } from './metrics';
import { personaRollup } from './overview';
import type { PlanConfig } from './plan';

export interface PersonaPlanRow {
  persona: string; kind: 'persona' | 'walk-ins' | 'unmapped'; channels: string[]; campaigns: string[];
  visitors: number; attendRate: number | null; showRate: number | null; cpv: number | null; spend: number;
  planSpend: number | null; baseVisitors: number | null; call: string | null;
  /** plain sentence when the data contradicts the call */
  conflict: string | null;
}

export function personaPlanRows(s: Snapshot, plan: PlanConfig): PersonaPlanRow[] {
  const { rows } = personaRollup(s);
  const paid = rows.filter(r => r.kind === 'persona' && r.cpv != null);
  const cheapest = paid.length > 1 ? paid.reduce((a, b) => (b.cpv! < a.cpv! ? b : a)) : null;
  const dearest = paid.length > 1 ? paid.reduce((a, b) => (b.cpv! > a.cpv! ? b : a)) : null;
  return rows.map(r => {
    const pp = plan.personas.find(p => p.name === r.persona);
    const chans = r.channels.map(ch => plan.channels[ch]).filter(Boolean);
    const planSpend = r.kind === 'persona' && chans.length && chans.every(c => c.base_spend_inr != null) ? chans.reduce((a, c) => a + c.base_spend_inr!, 0) : null;
    const call = pp?.call ?? null;
    let conflict: string | null = null;
    if (call && /cut/i.test(call) && cheapest?.persona === r.persona) conflict = `The plan says "${call}", but in this data ${r.persona} is the cheapest persona per visitor.`;
    if (call && /double|grow/i.test(call) && dearest?.persona === r.persona) conflict = `The plan says "${call}", but in this data ${r.persona} is the most expensive persona per visitor.`;
    return {
      persona: r.persona, kind: r.kind, channels: r.channels, campaigns: r.campaigns.map(c => c.name),
      visitors: r.visitors, attendRate: r.attendRate, showRate: r.showRate, cpv: r.cpv, spend: r.spend,
      planSpend, baseVisitors: pp?.base_visitors ?? null, call, conflict,
    };
  });
}
