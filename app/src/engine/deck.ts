// ENGINE (data only): measures the Part 1 deck quotes, computed from whatever data is active. Nothing here knows the
// deck's numbers; the tests compare these functions on the 2025 data with the deck (README "Numbers check").
import { cutoffMs, ts, type Dataset } from './data';
import { attributionAsOf, personTypes, registrationsAsOf, type Snapshot } from './metrics';

const div = (a: number, b: number) => (b ? a / b : null);

export interface FormFunnel {
  /** campaign-identified external people at the date */
  identified: number;
  /** of them: opened the registration form (a registration_start interaction) */
  started: number;
  /** identified but never opened the form */
  neverOpened: number;
  /** opened the form but did not register */
  quit: number;
  /** registered among those who opened the form */
  completed: number;
  /** completed ÷ started ("form completion") */
  completion: number | null;
}

/** The registration form, from the interactions log: never opened / opened and quit / completed. */
export function formFunnel(ds: Dataset, asOf: string): FormFunnel {
  const c = cutoffMs(asOf);
  const types = personTypes(ds);
  const regs = registrationsAsOf(ds, asOf);
  const attr = attributionAsOf(ds, asOf, regs);
  const ids = new Set(ds.tables.people.filter(p => types.get(String(p.person_id)) === 'external' && ts(p.first_seen_at) <= c && attr.get(String(p.person_id))).map(p => String(p.person_id)));
  const started = new Set(ds.tables.interactions.filter(i => i.event_type === 'registration_start' && ts(i.occurred_at) <= c && ids.has(String(i.person_id))).map(i => String(i.person_id)));
  const completed = [...started].filter(p => regs.has(p)).length;
  return { identified: ids.size, started: started.size, neverOpened: [...ids].filter(p => !started.has(p)).length, quit: started.size - completed, completed, completion: div(completed, started.size) };
}

/** Confirmed people who reached the gate but were not let in (denied or pending), per campaign. */
export function gateRejections(s: Snapshot): { campaign_id: string; campaign_name: string; channel: string; rejected: number }[] {
  return s.campaigns.map(c => ({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, channel: String(c.channel), rejected: c.funnel.reachedGate - c.funnel.admitted }));
}

/** People identified through the given channels per 100 campaign-identified people. */
export function per100Identified(s: Snapshot, channels: string[]): number | null {
  const n = s.campaigns.filter(c => channels.includes(String(c.channel))).reduce((a, c) => a + c.identified, 0);
  const all = s.campaigns.reduce((a, c) => a + c.identified, 0);
  const r = div(n, all);
  return r == null ? null : r * 100;
}

/** Gate pass rate: admitted ÷ reached the gate, for the given channels (e.g. ambassador sign-ups). */
export function gatePassRate(s: Snapshot, channels: string[]): number | null {
  if (s.phase === 'pre-event') return null;
  const cs = s.campaigns.filter(c => channels.includes(String(c.channel)));
  return div(cs.reduce((a, c) => a + c.funnel.admitted, 0), cs.reduce((a, c) => a + c.funnel.reachedGate, 0));
}

/** Clicks ÷ impressions for the given channels. */
export function clickRate(s: Snapshot, channels: string[]): number | null {
  const cs = s.campaigns.filter(c => channels.includes(String(c.channel)));
  return div(cs.reduce((a, c) => a + c.clicks, 0), cs.reduce((a, c) => a + c.impressions, 0));
}
