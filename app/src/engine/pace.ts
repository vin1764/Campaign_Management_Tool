// ENGINE (data only): the confirmation curve of a finished edition, the forecast of verified visitors at a date, and
// the measures the plan's pace lines and guardrails are compared with. Plan numbers (targets, caps, tolerances) are
// ARGUMENTS here; they come from src/config/plan-2026.json via engine/plan.ts and are never inlined.
import { addDays, daysBetween, eventDays, istDate, type Dataset } from './data';
import { attributionAsOf, personTypes, registrationsAsOf, snapshot, statusAsOf, type Snapshot } from './metrics';
import type { Assumptions } from './config';

const div = (a: number, b: number) => (b ? a / b : null);
/** the deck shows the curve in whole percent and the pace in tens; the same rounding is used here */
export const roundPct = (x: number) => Math.round(x * 100) / 100;
export const round10 = (x: number) => Math.round(x / 10) * 10;

export interface CurvePoint { weeksOut: number; date: string; share: number }
export interface ConfirmationCurve {
  eventStart: string;
  /** people confirmed at the end of the data (external) */
  finalConfirmed: number;
  /** share of them who had registered BEFORE each weeks-out date (event start − 7 × weeks) */
  points: CurvePoint[];
  /** the dataset's event name (so the UI can say which edition shaped the pace) */
  edition: string;
}

/** last date with any record in the data (the "end" of a finished edition) */
export function dataEnd(ds: Dataset): string {
  let m = istDate(ds.event.history_end ?? ds.event.event_ends_at);
  for (const c of ds.tables.checkins) { const d = istDate(c.occurred_at); if (d > m) m = d; }
  return m;
}

/** A finished edition = at least one external verified admission exists. Only then is "finally confirmed" known. */
export function isFinished(ds: Dataset): boolean {
  const types = personTypes(ds);
  return ds.tables.checkins.some(c => c.result === 'admitted' && c.verification === 'verified' && types.get(String(c.person_id)) === 'external');
}

/** Confirmation curve: of the people confirmed at the end, the share who registered before each weeks-out date.
 * null when the edition has not finished (final confirmations unknown) or nobody is confirmed. */
export function confirmationCurve(ds: Dataset, maxWeeks = 12): ConfirmationCurve | null {
  if (!isFinished(ds)) return null;
  const end = dataEnd(ds);
  const regs = registrationsAsOf(ds, end);
  const st = statusAsOf(ds, end);
  const confirmedRegDates = [...regs.values()].filter(r => st.get(r.registration_id)?.status === 'confirmed').map(r => istDate(r.registered_at));
  if (!confirmedRegDates.length) return null;
  const evStart = eventDays(ds.event)[0] ?? istDate(ds.event.event_starts_at);
  const points: CurvePoint[] = [];
  for (let w = maxWeeks; w >= 0; w--) {
    const date = addDays(evStart, -7 * w);
    points.push({ weeksOut: w, date, share: confirmedRegDates.filter(d => d < date).length / confirmedRegDates.length });
  }
  return { eventStart: evStart, finalConfirmed: confirmedRegDates.length, points, edition: String(ds.event.event_name ?? '') };
}

/** curve share at any number of days out (linear between weekly points; 1 on/after the event, 0 before the first point) */
export function shareAtDaysOut(curve: ConfirmationCurve, daysOut: number): number {
  if (daysOut <= 0) return 1;
  const w = daysOut / 7;
  const pts = [...curve.points].sort((a, b) => b.weeksOut - a.weeksOut);
  if (w >= pts[0].weeksOut) return pts[0].share;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (w <= a.weeksOut && w >= b.weeksOut) return b.share + (a.share - b.share) * ((w - b.weeksOut) / (a.weeksOut - b.weeksOut));
  }
  return 1;
}

/** Pace line for a confirmed target: target × curve share (whole percent), rounded to tens — as the deck does. */
export function paceLine(curve: ConfirmationCurve, target: number, weeks: number[] = curve.points.map(p => p.weeksOut)) {
  return weeks.map(w => {
    const p = curve.points.find(x => x.weeksOut === w);
    return { weeksOut: w, share: p ? roundPct(p.share) : null, confirmed: p ? round10(target * roundPct(p.share)) : null };
  });
}

// ------------------------------------------------------------------ reference rates (from a finished edition)
export interface ReferenceRates {
  edition: string;
  /** show-up (reached the gate ÷ confirmed) per channel id */
  showUpByChannel: Record<string, number>;
  showUpAll: number | null;
  /** walk-ins ÷ verified visitors who came through a campaign */
  walkInRatio: number | null;
  /** busiest event day's verified visitors ÷ all verified visitors */
  busiestDayShare: number | null;
  /** cumulative spend share at each days-out (for "spend vs plan to date") */
  spendShareAtDaysOut: (daysOut: number) => number | null;
  visitors: number; spend: number; costPerVisitor: number | null;
  curve: ConfirmationCurve | null;
}

const refCache = new WeakMap<Dataset, Map<string, ReferenceRates | null>>();
/** Rates of a finished edition (cached per dataset object + assumptions: datasets are immutable once built). */
export function referenceRates(ds: Dataset, A?: Partial<Assumptions>): ReferenceRates | null {
  const key = JSON.stringify(A ?? null);
  let m = refCache.get(ds);
  if (!m) { m = new Map(); refCache.set(ds, m); }
  if (!m.has(key)) m.set(key, computeReferenceRates(ds, A));
  return m.get(key)!;
}

function computeReferenceRates(ds: Dataset, A?: Partial<Assumptions>): ReferenceRates | null {
  if (!isFinished(ds)) return null;
  const end = dataEnd(ds);
  const s = snapshot(ds, end, A);
  const byCh: Record<string, { gate: number; conf: number }> = {};
  for (const c of s.campaigns) { const k = String(c.channel); byCh[k] ??= { gate: 0, conf: 0 }; byCh[k].gate += c.funnel.reachedGate; byCh[k].conf += c.funnel.confirmed; }
  const showUpByChannel = Object.fromEntries(Object.entries(byCh).filter(([, v]) => v.conf > 0).map(([k, v]) => [k, v.gate / v.conf]));
  const campaignVisitors = s.totals.visitors - s.totals.unattributedVisitors;
  const top = Math.max(0, ...s.totals.visitorsByDay.map(d => d.visitors));
  const evStart = s.eventDays[0];
  const total = s.totals.spend;
  return {
    edition: String(ds.event.event_name ?? ''), showUpByChannel, showUpAll: s.totals.showRate,
    walkInRatio: div(s.totals.walkinVisitors, campaignVisitors), busiestDayShare: div(top, s.totals.visitors),
    spendShareAtDaysOut: (daysOut: number) => {
      if (!(total > 0)) return null;
      const d = addDays(evStart, -Math.round(daysOut));
      const p = [...s.series].reverse().find(x => x.date <= d);
      return p ? p.cumSpend / total : 0;
    },
    visitors: s.totals.visitors, spend: total, costPerVisitor: s.totals.cpv, curve: confirmationCurve(ds),
  };
}

// ------------------------------------------------------------------ forecast at a date
export interface ChannelForecast { channel: string; confirmed: number; showUp: number | null; showUpBasis: 'measured' | 'reference' | 'reference (all channels)' | 'assumption'; expectedVisitors: number; spend: number; costPerExpectedVisitor: number | null }
export interface Forecast {
  asOf: string; phase: Snapshot['phase']; daysOut: number;
  confirmed: number; walkIns: number; walkInsBasis: 'actual' | 'reference ratio' | 'assumption';
  /** confirmed × each channel's show-up + walk-ins */
  visitors: number;
  byChannel: ChannelForecast[];
  /** shows which edition the rates came from */
  basis: string;
}

/** Confirmed people per channel at a date (latest status confirmed; one campaign per person) */
export function confirmedByChannel(ds: Dataset, date: string): Record<string, number> {
  const regs = registrationsAsOf(ds, date);
  const st = statusAsOf(ds, date);
  const attr = attributionAsOf(ds, date, regs);
  const chOf = new Map(ds.tables.campaigns.map(c => [String(c.campaign_id), String(c.channel)]));
  const out: Record<string, number> = {};
  for (const r of regs.values()) {
    if (st.get(r.registration_id)?.status !== 'confirmed') continue;
    const cid = attr.get(String(r.person_id));
    const ch = cid ? chOf.get(cid) ?? 'unknown' : 'unattributed';
    out[ch] = (out[ch] || 0) + 1;
  }
  return out;
}

/** Forecast of verified visitors at `asOf` = confirmed so far × each channel's show-up + walk-ins.
 * Show-up per channel: measured in this data once the fest has started; before it, the reference edition's rate for
 * that channel (or its all-channel rate), and only without any reference the expected show-up assumption. */
export function forecastAt(ds: Dataset, s: Snapshot, ref: ReferenceRates | null): Forecast {
  const post = s.phase !== 'pre-event';
  const daysOut = Math.max(0, daysBetween(s.asOf, s.eventDays[0]));
  const conf = confirmedByChannel(ds, s.asOf);
  const spendBy: Record<string, number> = {};
  const measured: Record<string, { gate: number; conf: number }> = {};
  for (const c of s.campaigns) {
    const k = String(c.channel); spendBy[k] = (spendBy[k] || 0) + c.spend;
    measured[k] ??= { gate: 0, conf: 0 }; measured[k].gate += c.funnel.reachedGate; measured[k].conf += c.funnel.confirmed;
  }
  const channels = [...new Set([...Object.keys(conf), ...Object.keys(spendBy)])].filter(ch => ch !== 'unattributed');
  const byChannel: ChannelForecast[] = channels.map(ch => {
    const n = conf[ch] || 0;
    let showUp: number | null; let basis: ChannelForecast['showUpBasis'];
    if (post && measured[ch]?.conf) { showUp = measured[ch].gate / measured[ch].conf; basis = 'measured'; }
    else if (ref?.showUpByChannel[ch] != null) { showUp = ref.showUpByChannel[ch]; basis = 'reference'; }
    else if (ref?.showUpAll != null) { showUp = ref.showUpAll; basis = 'reference (all channels)'; }
    else { showUp = s.assumptions.expectedShowRate; basis = 'assumption'; }
    const expectedVisitors = n * (showUp ?? 0);
    const spend = spendBy[ch] || 0;
    return { channel: ch, confirmed: n, showUp, showUpBasis: basis, expectedVisitors, spend, costPerExpectedVisitor: spend > 0 && expectedVisitors > 0 ? spend / expectedVisitors : null };
  });
  const campaignExpected = byChannel.reduce((a, c) => a + c.expectedVisitors, 0);
  let walkIns: number, walkInsBasis: Forecast['walkInsBasis'];
  if (post) { walkIns = s.totals.walkinVisitors; walkInsBasis = 'actual'; }
  else if (ref?.walkInRatio != null) { walkIns = campaignExpected * ref.walkInRatio; walkInsBasis = 'reference ratio'; }
  else { walkIns = campaignExpected * s.assumptions.walkinShare; walkInsBasis = 'assumption'; }
  const confirmed = Object.entries(conf).reduce((a, [, v]) => a + v, 0);
  return {
    asOf: s.asOf, phase: s.phase, daysOut, confirmed, walkIns: Math.round(walkIns), walkInsBasis,
    visitors: Math.round(campaignExpected + walkIns), byChannel: byChannel.sort((a, b) => b.expectedVisitors - a.expectedVisitors),
    basis: post ? 'show-up measured in this data' : ref ? `show-up per channel from ${ref.edition}` : 'expected show-up assumption',
  };
}

/** Weekly confirmed people (actual) up to the as-of date, for the pace chart */
export function weeklyConfirmed(ds: Dataset, asOf: string, weeks: number[]): { weeksOut: number; date: string; confirmed: number | null }[] {
  const evStart = eventDays(ds.event)[0] ?? istDate(ds.event.event_starts_at);
  return weeks.map(w => {
    const date = addDays(evStart, -7 * w);
    if (date > asOf) return { weeksOut: w, date, confirmed: null };
    return { weeksOut: w, date, confirmed: Object.values(confirmedByChannel(ds, date)).reduce((a, b) => a + b, 0) };
  });
}


/** Factor that turns confirmed people into expected verified visitors with the reference edition's rates:
 * all-channel show-up × (1 + walk-in ratio). Used to draw the pace lines in visitors next to the forecast. */
export function visitorFactor(ref: ReferenceRates | null): number | null {
  return ref?.showUpAll == null ? null : ref.showUpAll * (1 + (ref.walkInRatio ?? 0));
}

/** Weekly forecast of verified visitors up to the as-of date: confirmed people at each week × each channel's show-up
 * (reference edition; its all-channel rate for a channel it did not have; the expected show-up assumption without any
 * reference) + walk-ins (reference walk-in ratio, else the walk-in assumption). Same formula as forecastAt before the
 * fest, so the line and the forecast number agree. */
export function weeklyForecast(ds: Dataset, asOf: string, weeks: number[], ref: ReferenceRates | null, A: Assumptions): { weeksOut: number; date: string; visitors: number | null }[] {
  const evStart = eventDays(ds.event)[0] ?? istDate(ds.event.event_starts_at);
  const show = (ch: string) => ref?.showUpByChannel[ch] ?? ref?.showUpAll ?? A.expectedShowRate;
  const walk = ref?.walkInRatio ?? A.walkinShare;
  return weeks.map(w => {
    const date = addDays(evStart, -7 * w);
    if (date > asOf || date < istDate(ds.event.history_start)) return { weeksOut: w, date, visitors: null };
    const conf = confirmedByChannel(ds, date);
    const exp = Object.entries(conf).filter(([ch]) => ch !== 'unattributed').reduce((a, [ch, n]) => a + n * show(ch), 0);
    return { weeksOut: w, date, visitors: Math.round(exp * (1 + walk)) };
  });
}
