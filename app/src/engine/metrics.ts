import { addDays, cutoffMs, daysBetween, eventDays, istDate, ts, type Dataset, type Row } from './data';
import { DEFAULT_ASSUMPTIONS, withDefaults, type Assumptions } from './config';

// Assumptions live in ./config (one editable place). Re-exported for existing imports.
export { DEFAULT_ASSUMPTIONS, type Assumptions } from './config';

export interface CampaignMetrics {
  campaign_id: string; campaign_name: string; channel: string; owner_name: string; owner_id: string;
  planned_start_at: string; planned_end_at: string; target_audience: string; objective: string;
  spend: number; impressions: number; clicks: number; ctr: number | null; reported_reach_sum: number;
  sessions: number; registration_starts: number;
  /** Funnel stages all use ONE campaign per person (see attributionAsOf), so each stage is a subset of people of the stage before. */
  identified: number;
  /** registered people attributed to this campaign (= registrations whose recorded source is this campaign) */
  registered: number;
  /** attributed verified visitors who had a registration (show-up numerator) */
  registeredVisitors: number;
  /** strictly nested funnel (identified ⊇ registered ⊇ confirmed ⊇ reached gate ⊇ admitted) */
  funnel: Funnel;
  /** attributed verified visitors outside the nested funnel; funnel.admitted + both = visitors */
  side: { attendedWithoutConfirming: number; attendedWithoutRegistering: number };
  confirmed: number; cancelled: number; waitlisted: number; interested: number;
  visitors: number;
  regRate: number | null; confirmedRate: number | null; cancelRate: number | null;
  /** SHOW-UP (deck definition): confirmed people who reached the gate (any check-in record) ÷ confirmed. null before the event. */
  showRate: number | null;
  /** ATTEND (deck definition): verified visitors ÷ identified people. null before the event. */
  attendRate: number | null;
  cpl: number | null; cpr: number | null; cpv: number | null;
  emailSent: number; emailOpened: number; emailClicked: number; optedOut: number; questions: number; brochures: number;
  emailOpenRate: number | null; emailClickRate: number | null;
  regsLast7: number; regsPrev7: number; momentum: number | null;
  spendShare: number | null; visitorShare: number | null;
  /** share of all campaign-attributed registrations (used before the event, when there are no visitors yet) */
  regShare: number | null;
  /** share of all campaign-attributed identified people */
  identifiedShare: number | null;
}

/** Strictly nested from "confirmed" down: reachedGate and admitted only count people CONFIRMED at the date. */
export interface Funnel {
  identified: number; registered: number; confirmed: number;
  /** confirmed AND at least one check-in record (admitted, denied or pending) */
  reachedGate: number;
  /** confirmed AND admitted + verified */
  admitted: number;
}
/** Verified visitors who did not come through the nested funnel. funnel.admitted + these = all verified visitors. */
export interface FunnelSide {
  /** registered, NOT confirmed at the date, admitted + verified */
  attendedWithoutConfirming: number;
  /** no registration, not a walk-in (e.g. identified through a campaign, admitted at the gate) */
  attendedWithoutRegistering: number;
  /** no registration, first touch = walk_in */
  walkIns: number;
}

/** Shown wherever per-campaign email / engagement rates appear. */
export const ENGAGEMENT_ATTRIBUTION_NOTE = 'Email and engagement rates are grouped by the campaign recorded on each interaction (its action context), not by the person\'s funnel campaign.';

export interface Targets {
  effective_at: string; target_version: string;
  identified_external_people_goal: number; registration_goal: number;
  unique_external_visitors_goal: number; marketing_budget_inr: number;
}

export interface DayPoint {
  date: string; newRegs: number; cumRegs: number; newIdentified: number; cumIdentified: number;
  spend: number; cumSpend: number; impressions: number; clicks: number; sessions: number; starts: number;
  visitors: number; regGoal: number | null; budget: number | null;
}

export interface Snapshot {
  asOf: string;
  phase: 'pre-event' | 'event-days' | 'post-event';
  event: Row;
  /** IST calendar days of the event, derived from the Event sheet */
  eventDays: string[];
  /** assumptions/policy this snapshot was computed with */
  assumptions: Assumptions;
  /** share of registrations whose recorded campaign equals the person's first-touch campaign (null if no registrations) */
  attributionAgreement: number | null;
  targets: Targets | null;
  targetHistory: Targets[];
  totals: {
    identified: number; identifiedAllTypes: number; registered: number;
    confirmed: number; cancelled: number; waitlisted: number; interested: number;
    visitors: number; registeredVisitors: number; walkinVisitors: number; unattributedVisitors: number;
    /** external identified people attributed to some campaign (excludes walk-ins and other unattributed identities) */
    identifiedAttributed: number;
    /** counts against a goal's deadline (the moment the event opens): what counted in time vs what arrived later */
    byDeadline: {
      deadline: string;
      identifiedBefore: number; identifiedAfter: number; identifiedAfterWalkIns: number;
      registeredBefore: number; registeredAfter: number;
    };
    /** strictly nested funnel over campaign-identified people (walk-ins are only a side bucket) */
    funnel: Funnel;
    /** funnel.admitted + side.attendedWithoutConfirming + side.attendedWithoutRegistering + side.walkIns = visitors */
    side: FunnelSide;
    admissionEvents: number; nonExternalAdmittedPeople: number; deniedEvents: number; pendingEvents: number;
    /** verified visitors per event day, for every day in the Event sheet's range */
    visitorsByDay: { date: string; visitors: number }[];
    /** visitors admitted on 2+ different event days */
    visitorsMultiDay: number;
    /** visitors whose verified admissions all fall outside the Event sheet's days (data-quality signal) */
    visitorsOutsideEventDays: number;

    spend: number; budget: number | null; impressions: number; clicks: number; sessions: number; starts: number;
    reachSum: number; ctr: number | null; regRate: number | null;
    /** SHOW-UP: confirmed who reached the gate ÷ confirmed (deck definition) */
    showRate: number | null;
    /** ATTEND: verified visitors ÷ identified (deck definition) */
    attendRate: number | null;
    /** admitted + verified confirmed ÷ confirmed (gate rejections and pending scans excluded) */
    confirmedShowRate: number | null;
    cpl: number | null; cpr: number | null; cpv: number | null;
  };
  campaigns: CampaignMetrics[];
  /** cost benchmarks for decisions: total spend / total outcomes, with campaigns that have no positive spend removed from the denominator; null if no spend */
  blended: { cpl: number | null; cpr: number | null; cpv: number | null; campaignsIncluded: string[]; campaignsExcluded: string[] };
  /** label for per-campaign email / engagement rates (they use the interaction's own campaign) */
  engagementAttribution: string;
  series: DayPoint[];
  projection: Projection;
  notes: string[];
}

export interface Projection {
  basis: 'actual' | 'projected';
  daysToEvent: number;
  regPacePerDay: number;
  projectedRegistrations: number;
  projectedVisitors: number;
  projectedSpend: number;
  requiredRegPacePerDay: number | null;
  goalVisitors: number | null;
  goalRegistrations: number | null;
  assumptionsUsed: string[];
  /** only when the venue-capacity assumption is set: the peak event day vs capacity */
  capacity: CapacityCheck | null;
}

export interface CapacityCheck {
  perDay: number;
  /** projected (pre-event, visitors spread evenly over the event days — assumption) or actual peak-day verified visitors */
  peakDay: number;
  peakDate: string | null;
  basis: 'projected' | 'actual';
  binds: boolean;
  /** pre-event only: visitors removed by the cap */
  cappedBy: number;
}

const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);
/** Cost per outcome. Undefined (null) when no positive spend is recorded: "no spend row" is not proof of zero
 * acquisition cost, and a ₹0 cost would otherwise rank as the cheapest channel. */
const cost = (spend: number, n: number): number | null => (spend > 0 ? div(spend, n) : null);
const sum = (rows: Row[], f: string) => rows.reduce((s, r) => s + (Number(r[f]) || 0), 0);

export function targetsAsOf(ds: Dataset, asOf: string): Targets | null {
  const c = cutoffMs(asOf);
  const t = ds.tables.targets
    .filter(r => ts(r.effective_at) <= c)
    .sort((a, b) => ts(a.effective_at) - ts(b.effective_at));
  return (t[t.length - 1] as Targets) ?? null;
}

/** Latest full-state registration version at or before the snapshot, per registration_id. */
export function statusAsOf(ds: Dataset, asOf: string): Map<string, Row> {
  const c = cutoffMs(asOf);
  const m = new Map<string, Row>();
  for (const h of ds.tables.regHistory) {
    const t = ts(h.effective_at);
    if (!(t <= c)) continue;
    const prev = m.get(h.registration_id);
    if (!prev || t > ts(prev.effective_at) || (t === ts(prev.effective_at) && String(h.history_id) > String(prev.history_id))) m.set(h.registration_id, h);
  }
  return m;
}

/** Earliest registration (then lowest id) per EXTERNAL person at or before the date — independent of row order. */
export function registrationsAsOf(ds: Dataset, asOf: string): Map<string, Row> {
  const c = cutoffMs(asOf);
  const types = personTypes(ds);
  const regs = ds.tables.registrations.filter(r => ts(r.registered_at) <= c && types.get(String(r.person_id)) === 'external');
  regs.sort((a, b) => ts(a.registered_at) - ts(b.registered_at) || String(a.registration_id).localeCompare(String(b.registration_id)));
  const m = new Map<string, Row>();
  for (const r of regs) if (!m.has(String(r.person_id))) m.set(String(r.person_id), r);
  return m;
}

/** ONE campaign per person for the whole funnel, as of the date:
 *  registered → the campaign recorded on their (earliest) registration; otherwise → their first-touch campaign (People).
 *  null = unattributed (e.g. walk-ins). Check-in campaign_id is not used. */
export function attributionAsOf(ds: Dataset, asOf: string, regByPerson: Map<string, Row> = registrationsAsOf(ds, asOf)): Map<string, string | null> {
  const m = new Map<string, string | null>();
  for (const p of ds.tables.people) {
    const pid = String(p.person_id);
    const reg = regByPerson.get(pid);
    const cid = reg ? reg.campaign_id : p.first_campaign_id;
    m.set(pid, cid == null || cid === '' ? null : String(cid));
  }
  return m;
}

export function personTypes(ds: Dataset): Map<string, string> {
  return new Map(ds.tables.people.map(p => [String(p.person_id), String(p.person_type)]));
}

export function snapshot(ds: Dataset, asOf: string, assumptions: Partial<Assumptions> = DEFAULT_ASSUMPTIONS): Snapshot {
  const A = withDefaults(assumptions);
  const c = cutoffMs(asOf);
  const ev = ds.event;
  const evDays = eventDays(ev);
  const evStartDate = evDays[0] ?? istDate(ev.event_starts_at);
  const evEndDate = evDays[evDays.length - 1] ?? istDate(ev.event_ends_at);
  const phase: Snapshot['phase'] = asOf < evStartDate ? 'pre-event' : asOf <= evEndDate ? 'event-days' : 'post-event';
  const types = personTypes(ds);
  const isExt = (pid: any) => types.get(String(pid)) === 'external';

  const targets = targetsAsOf(ds, asOf);
  const targetHistory = [...ds.tables.targets].sort((a, b) => ts(a.effective_at) - ts(b.effective_at)) as Targets[];

  // ---- identified people
  const peopleAll = ds.tables.people.filter(p => ts(p.first_seen_at) <= c);
  const peopleExt = peopleAll.filter(p => p.person_type === 'external');

  // ---- registrations (external people only; one registration per person in source, but count distinct people anyway)
  const regByPerson = registrationsAsOf(ds, asOf);
  const attr = attributionAsOf(ds, asOf, regByPerson);
  const campaignOf = (pid: string) => attr.get(pid) ?? null;
  const status = statusAsOf(ds, asOf);
  const statusOf = (rid: string) => status.get(rid)?.status ?? 'interested';

  // ---- check-ins: only admitted + verified + external establish a visitor
  const chk = ds.tables.checkins.filter(x => ts(x.occurred_at) <= c);
  const verified = chk.filter(x => x.result === 'admitted' && x.verification === 'verified');
  const visitorDays = new Map<string, Set<string>>();
  const nonExt = new Set<string>();
  for (const x of verified) {
    const pid = String(x.person_id);
    if (!isExt(pid)) { nonExt.add(pid); continue; }
    if (!visitorDays.has(pid)) visitorDays.set(pid, new Set());
    visitorDays.get(pid)!.add(istDate(x.occurred_at));
  }
  const scannedExt = new Set(chk.filter(x => isExt(x.person_id)).map(x => String(x.person_id)));
  const visitors = visitorDays.size;
  const registeredVisitors = [...visitorDays.keys()].filter(p => regByPerson.has(p)).length;
  const touch = new Map(ds.tables.people.map(p => [String(p.person_id), p.first_touch_source]));
  const walkins = [...visitorDays.keys()].filter(p => !regByPerson.has(p) && touch.get(p) === 'walk_in').length;
  const unattributed = [...visitorDays.keys()].filter(p => !campaignOf(p)).length;
  // per event day — as many days as the Event sheet spans
  const evDaySet = new Set(evDays);
  const byDay = new Map(evDays.map(d => [d, 0]));
  let multiDay = 0, outside = 0;
  for (const s of visitorDays.values()) {
    const onEventDays = [...s].filter(d => evDaySet.has(d));
    for (const d of onEventDays) byDay.set(d, (byDay.get(d) || 0) + 1);
    if (onEventDays.length >= 2) multiDay++;
    if (onEventDays.length === 0) outside++;
  }
  const visitorsByDay = evDays.map(d => ({ date: d, visitors: byDay.get(d) || 0 }));

  // ---- status counts
  const sc = { confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0 } as Record<string, number>;
  for (const r of regByPerson.values()) sc[statusOf(r.registration_id)] = (sc[statusOf(r.registration_id)] || 0) + 1;
  const confirmedPeople = new Set([...regByPerson.values()].filter(r => statusOf(r.registration_id) === 'confirmed').map(r => String(r.person_id)));
  const confirmedVisitors = [...visitorDays.keys()].filter(p => confirmedPeople.has(p)).length;
  const reachedGate = [...confirmedPeople].filter(p => scannedExt.has(p)).length;

  // ---- marketing
  const daily = ds.tables.daily.filter(d => String(d.activity_date) <= asOf);
  const spend = sum(daily, 'marketing_spend_inr');
  const inter = ds.tables.interactions.filter(i => ts(i.occurred_at) <= c);

  // ---- campaigns
  const W = Math.max(1, Math.round(A.momentumWindowDays));
  const lastDay = asOf, last7Start = addDays(asOf, -(W - 1)), prev7Start = addDays(asOf, -(2 * W - 1)), prev7End = addDays(asOf, -W);
  const totalSpend = spend;
  const campaigns: CampaignMetrics[] = ds.tables.campaigns.map(cm => {
    const id = cm.campaign_id;
    const dd = daily.filter(d => d.campaign_id === id);
    const cSpend = sum(dd, 'marketing_spend_inr');
    const impressions = sum(dd, 'impressions'), clicks = sum(dd, 'clicks');
    const identified = peopleExt.filter(p => campaignOf(String(p.person_id)) === id).length;
    const cRegs = [...regByPerson.values()].filter(r => campaignOf(String(r.person_id)) === id);
    const cVisitorIds = [...visitorDays.keys()].filter(p => campaignOf(p) === id);
    const cVisitors = cVisitorIds.length;
    const cRegVisitors = cVisitorIds.filter(p => regByPerson.has(p)).length;
    const cConfirmed = [...regByPerson.values()].filter(r => campaignOf(String(r.person_id)) === id && confirmedPeople.has(String(r.person_id))).map(r => String(r.person_id));
    const funnel: Funnel = {
      identified, registered: cRegs.length, confirmed: cConfirmed.length,
      reachedGate: cConfirmed.filter(p => scannedExt.has(p)).length, admitted: cConfirmed.filter(p => visitorDays.has(p)).length,
    };
    const side = {
      attendedWithoutConfirming: cVisitorIds.filter(p => regByPerson.has(p) && !confirmedPeople.has(p)).length,
      attendedWithoutRegistering: cVisitorIds.filter(p => !regByPerson.has(p)).length,
    };
    const st = { confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0 } as Record<string, number>;
    for (const r of cRegs) st[statusOf(r.registration_id)] = (st[statusOf(r.registration_id)] || 0) + 1;
    const ci = inter.filter(i => i.campaign_id === id);
    const distinct = (t: string) => new Set(ci.filter(i => i.event_type === t).map(i => i.person_id)).size;
    const regDate = (r: Row) => istDate(r.registered_at);
    const regsLast7 = cRegs.filter(r => regDate(r) >= last7Start && regDate(r) <= lastDay).length;
    const regsPrev7 = cRegs.filter(r => regDate(r) >= prev7Start && regDate(r) <= prev7End).length;
    const emailSent = distinct('nurture_email_sent'), emailOpened = distinct('nurture_email_opened'), emailClicked = distinct('nurture_email_clicked');
    return {
      campaign_id: id, campaign_name: cm.campaign_name, channel: cm.channel, owner_name: cm.owner_name, owner_id: cm.owner_id,
      planned_start_at: cm.planned_start_at, planned_end_at: cm.planned_end_at, target_audience: cm.target_audience, objective: cm.objective,
      spend: cSpend, impressions, clicks, ctr: div(clicks, impressions), reported_reach_sum: sum(dd, 'reported_reach'),
      sessions: sum(dd, 'landing_page_sessions'), registration_starts: sum(dd, 'registration_starts'),
      identified, registered: cRegs.length, registeredVisitors: cRegVisitors, funnel, side,
      confirmed: st.confirmed || 0, cancelled: st.cancelled || 0, waitlisted: st.waitlisted || 0, interested: st.interested || 0,
      visitors: cVisitors,
      regRate: div(cRegs.length, identified), confirmedRate: div(st.confirmed || 0, cRegs.length), cancelRate: div(st.cancelled || 0, cRegs.length),
      showRate: phase === 'pre-event' ? null : div(funnel.reachedGate, funnel.confirmed),
      attendRate: phase === 'pre-event' ? null : div(cVisitors, identified),
      cpl: cost(cSpend, identified), cpr: cost(cSpend, cRegs.length), cpv: phase === 'pre-event' ? null : cost(cSpend, cVisitors),
      emailSent, emailOpened, emailClicked, optedOut: distinct('opted_out'), questions: distinct('event_question_submitted'), brochures: distinct('brochure_download'),
      emailOpenRate: div(emailOpened, emailSent), emailClickRate: div(emailClicked, emailSent),
      regsLast7, regsPrev7, momentum: regsPrev7 > 0 ? regsLast7 / regsPrev7 - 1 : null,
      spendShare: cSpend >= 0 ? div(cSpend, totalSpend) : null, visitorShare: null, regShare: null, identifiedShare: null,
    } as CampaignMetrics;
  });
  const attributedVisitors = campaigns.reduce((a, cm) => a + cm.visitors, 0);
  const attributedRegs = campaigns.reduce((a, cm) => a + cm.registered, 0), attributedIdentified = campaigns.reduce((a, cm) => a + cm.identified, 0);
  campaigns.forEach(cm => {
    cm.visitorShare = div(cm.visitors, attributedVisitors); cm.regShare = div(cm.registered, attributedRegs); cm.identifiedShare = div(cm.identified, attributedIdentified);
  });
  // decision benchmarks: net spend of campaigns with spend > 0 ÷ outcomes ATTRIBUTED to those campaigns.
  // Walk-ins, other unattributed outcomes and zero-spend campaigns are outside both numerator and denominator.
  const paid = campaigns.filter(cm => cm.spend > 0);
  const paidSpend = paid.reduce((a, cm) => a + cm.spend, 0);
  const bsum = (f: (cm: CampaignMetrics) => number) => paid.reduce((a, cm) => a + f(cm), 0);
  const blended = {
    cpl: cost(paidSpend, bsum(cm => cm.identified)), cpr: cost(paidSpend, bsum(cm => cm.registered)),
    cpv: phase === 'pre-event' ? null : cost(paidSpend, bsum(cm => cm.visitors)),
    campaignsIncluded: paid.map(cm => cm.campaign_id), campaignsExcluded: campaigns.filter(cm => cm.spend <= 0).map(cm => cm.campaign_id),
  };

  // ---- daily series
  const start = istDate(ev.history_start);
  const nDays = Math.max(0, daysBetween(start, asOf));
  const series: DayPoint[] = [];
  const regsByDay = new Map<string, number>();
  for (const r of regByPerson.values()) { const d = istDate(r.registered_at); regsByDay.set(d, (regsByDay.get(d) || 0) + 1); }
  const idByDay = new Map<string, number>();
  for (const p of peopleExt) { const d = istDate(p.first_seen_at); idByDay.set(d, (idByDay.get(d) || 0) + 1); }
  const dailyByDay = new Map<string, Row[]>();
  for (const d of daily) { const k = String(d.activity_date); if (!dailyByDay.has(k)) dailyByDay.set(k, []); dailyByDay.get(k)!.push(d); }
  const visByDay = new Map<string, number>();
  for (const s of visitorDays.values()) for (const d of s) visByDay.set(d, (visByDay.get(d) || 0) + 1);
  let cr = 0, ci = 0, cs = 0;
  for (let i = 0; i <= nDays; i++) {
    const d = addDays(start, i);
    const dr = dailyByDay.get(d) || [];
    cr += regsByDay.get(d) || 0; ci += idByDay.get(d) || 0; const sp = sum(dr, 'marketing_spend_inr'); cs += sp;
    const t = targetsAsOf(ds, d);
    series.push({ date: d, newRegs: regsByDay.get(d) || 0, cumRegs: cr, newIdentified: idByDay.get(d) || 0, cumIdentified: ci,
      spend: sp, cumSpend: cs, impressions: sum(dr, 'impressions'), clicks: sum(dr, 'clicks'), sessions: sum(dr, 'landing_page_sessions'),
      starts: sum(dr, 'registration_starts'), visitors: visByDay.get(d) || 0, regGoal: t?.registration_goal ?? null, budget: t?.marketing_budget_inr ?? null });
  }

  // ---- projection (never uses post-snapshot outcomes)
  const daysToEvent = Math.max(0, daysBetween(asOf, evStartDate));
  const win = series.slice(-A.paceWindowDays);
  const regPace = win.length ? win.reduce((s, p) => s + p.newRegs, 0) / win.length : 0;
  const spendPace = win.length ? win.reduce((s, p) => s + p.spend, 0) / win.length : 0;
  let projection: Projection;
  if (phase === 'pre-event') {
    const projRegs = regByPerson.size + regPace * daysToEvent;
    // forecast = confirmed × show-up + walk-ins; future registrations confirm at today's measured rate (registered → confirmed)
    const confShare = regByPerson.size ? confirmedPeople.size / regByPerson.size : 1;
    const projVisitorsReg = projRegs * confShare * A.expectedShowRate;
    const uncapped = Math.round(projVisitorsReg * (1 + A.walkinShare));
    const nDays = Math.max(1, evDays.length);
    const cap = A.venueCapacityPerDay;
    const peak = Math.ceil(uncapped / nDays);
    const capped = cap != null && peak > cap ? cap * nDays : uncapped;
    projection = {
      basis: 'projected', daysToEvent, regPacePerDay: regPace,
      projectedRegistrations: Math.round(projRegs),
      projectedVisitors: capped,
      capacity: cap == null ? null : { perDay: cap, peakDay: peak, peakDate: null, basis: 'projected', binds: peak > cap, cappedBy: uncapped - capped },
      projectedSpend: Math.round(spend + spendPace * daysToEvent),
      requiredRegPacePerDay: targets && daysToEvent > 0 ? Math.max(0, (targets.registration_goal - regByPerson.size) / daysToEvent) : null,
      goalVisitors: targets?.unique_external_visitors_goal ?? null, goalRegistrations: targets?.registration_goal ?? null,
      assumptionsUsed: [
        `Registration run-rate = average of last ${A.paceWindowDays} days (${regPace.toFixed(1)}/day) continued for ${daysToEvent} days to the event.`,
        `Registered → confirmed ${(confShare * 100).toFixed(0)}% (measured so far), continued for new registrations.`,
        `Show-up ${(A.expectedShowRate * 100).toFixed(0)}% of confirmed reach the gate (assumption, editable). No check-ins exist yet at this date, so the actual rate cannot be measured.`,
        `Walk-ins = ${(A.walkinShare * 100).toFixed(0)}% of registered visitors (assumption).`,
        ...(cap == null ? [] : [`Venue capacity ${cap}/day (assumption) over ${nDays} event day${nDays === 1 ? '' : 's'}, visitors spread evenly (assumption): projected peak day ${peak} → ${peak > cap ? `capacity binds; projection capped from ${uncapped} to ${capped}` : 'capacity does not bind'}.`]),
      ],
    };
  } else {
    projection = {
      basis: 'actual', daysToEvent: 0, regPacePerDay: regPace, projectedRegistrations: regByPerson.size,
      projectedVisitors: visitors, projectedSpend: spend, requiredRegPacePerDay: null,
      goalVisitors: targets?.unique_external_visitors_goal ?? null, goalRegistrations: targets?.registration_goal ?? null,
      assumptionsUsed: phase === 'event-days' ? ['Event in progress: visitor count is actual-to-date, not final.'] : ['Event finished: figures are actuals.'],
      capacity: null,
    };
    if (A.venueCapacityPerDay != null) {
      const top = visitorsByDay.reduce<{ date: string; visitors: number } | null>((m, d) => (!m || d.visitors > m.visitors ? d : m), null);
      const cap = A.venueCapacityPerDay;
      projection.capacity = { perDay: cap, peakDay: top?.visitors ?? 0, peakDate: top?.date ?? null, basis: 'actual', binds: (top?.visitors ?? 0) >= cap, cappedBy: 0 };
      projection.assumptionsUsed.push(`Venue capacity ${cap}/day (assumption): actual peak day ${top?.date ?? 'n/a'} had ${top?.visitors ?? 0} verified visitors → capacity ${(top?.visitors ?? 0) >= cap ? 'was reached' : 'did not bind'}.`);
    }
  }

  // walk-ins (and anyone else without a campaign) are NOT part of the funnel's "identified": they only appear as a side bucket
  const campaignIdentified = peopleExt.filter(p => campaignOf(String(p.person_id))).length;
  const evStartMs = ts(ev.event_starts_at);
  const notes: string[] = [];
  const dup = ds.duplicatesRemoved;
  const dupTxt = Object.entries(dup).filter(([, v]) => v > 0).map(([k, v]) => `${k}: ${v}`).join(', ');
  if (dupTxt) notes.push(`Import-copy duplicates removed by stable ID — ${dupTxt}.`);
  notes.push('Visitors = distinct external people with ≥1 admitted + verified check-in. Internal/staff/test, denied and pending scans are excluded.');
  // attribution: compare the registration's recorded source with the person's first-touch campaign — computed, not assumed
  const firstCampaign = new Map(ds.tables.people.map(p => [String(p.person_id), p.first_campaign_id ?? null]));
  const regList = [...regByPerson.values()];
  const agree = regList.filter(r => String(r.campaign_id ?? '') === String(firstCampaign.get(String(r.person_id)) ?? '')).length;
  const attributionAgreement = div(agree, regList.length);
  notes.push(`Campaign attribution: one campaign per person across the whole funnel — the campaign on their registration if they registered, otherwise their first-touch campaign; people with neither (e.g. walk-ins) are unattributed. ${attributionAgreement == null ? 'No registrations yet to compare.'
    : attributionAgreement === 1 ? 'For every registration in this data the registration campaign equals the first-touch campaign.'
    : `For ${(attributionAgreement * 100).toFixed(1)}% of registrations the registration campaign equals the first-touch campaign; ${regList.length - agree} registered people are counted under their registration campaign at every stage.`}`);
  if (outside > 0) notes.push(`${outside} verified visitor(s) were admitted only on dates outside the Event sheet's days (${evStartDate} to ${evEndDate}); they are counted as visitors but not in any event day.`);
  notes.push('Reach / impressions / clicks / sessions are anonymous event counts — summing them does not give unique people.');

  return {
    asOf, phase, event: ev, eventDays: evDays, assumptions: A, attributionAgreement, targets, targetHistory,
    totals: {
      identified: peopleExt.length, identifiedAllTypes: peopleAll.length, registered: regByPerson.size,
      confirmed: sc.confirmed || 0, cancelled: sc.cancelled || 0, waitlisted: sc.waitlisted || 0, interested: sc.interested || 0,
      visitors, registeredVisitors, walkinVisitors: walkins, unattributedVisitors: unattributed,
      identifiedAttributed: campaignIdentified,
      byDeadline: {
        deadline: String(ev.event_starts_at ?? ''),
        identifiedBefore: peopleExt.filter(p => ts(p.first_seen_at) < evStartMs).length,
        identifiedAfter: peopleExt.filter(p => !(ts(p.first_seen_at) < evStartMs)).length,
        identifiedAfterWalkIns: peopleExt.filter(p => !(ts(p.first_seen_at) < evStartMs) && touch.get(String(p.person_id)) === 'walk_in').length,
        registeredBefore: [...regByPerson.values()].filter(r => ts(r.registered_at) < evStartMs).length,
        registeredAfter: [...regByPerson.values()].filter(r => !(ts(r.registered_at) < evStartMs)).length,
      },
      funnel: {
        identified: campaignIdentified, registered: regByPerson.size, confirmed: confirmedPeople.size,
        reachedGate, admitted: confirmedVisitors,
      },
      side: {
        attendedWithoutConfirming: [...visitorDays.keys()].filter(p => regByPerson.has(p) && !confirmedPeople.has(p)).length,
        attendedWithoutRegistering: [...visitorDays.keys()].filter(p => !regByPerson.has(p) && touch.get(p) !== 'walk_in').length,
        walkIns: walkins,
      },
      admissionEvents: verified.length, nonExternalAdmittedPeople: nonExt.size,
      deniedEvents: chk.filter(x => x.result === 'denied').length, pendingEvents: chk.filter(x => x.result === 'pending').length,
      visitorsByDay, visitorsMultiDay: multiDay, visitorsOutsideEventDays: outside,

      spend, budget: targets?.marketing_budget_inr ?? null,
      impressions: sum(daily, 'impressions'), clicks: sum(daily, 'clicks'), sessions: sum(daily, 'landing_page_sessions'), starts: sum(daily, 'registration_starts'),
      reachSum: sum(daily, 'reported_reach'),
      ctr: div(sum(daily, 'clicks'), sum(daily, 'impressions')),
      regRate: div(regByPerson.size, campaignIdentified),
      showRate: phase === 'pre-event' ? null : div(reachedGate, confirmedPeople.size),
      attendRate: phase === 'pre-event' ? null : div(visitors, peopleExt.length),
      confirmedShowRate: phase === 'pre-event' ? null : div(confirmedVisitors, sc.confirmed || 0),
      cpl: cost(spend, campaignIdentified), cpr: cost(spend, regByPerson.size), cpv: phase === 'pre-event' ? null : cost(spend, visitors),
    },
    campaigns, blended, engagementAttribution: ENGAGEMENT_ATTRIBUTION_NOTE, series, projection, notes,
  };
}
