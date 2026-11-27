import { cutoffMs, daysBetween, eventDays, istDate, ts, type Dataset, type Row } from './data';
import { elasticityFor, withDefaults, type Assumptions } from './config';
import { attributionAsOf, personTypes, registrationsAsOf, snapshot, statusAsOf, type CampaignMetrics, type Snapshot } from './metrics';
import { EVENT_TYPES } from './schema';

// Every "why" sentence in this file is either (a) computed from the active dataset as of the snapshot date, or
// (b) explicitly worded as a hypothesis / missing data. Nothing here may quote a number from a particular dataset.

const pct = (x: number | null | undefined, digits = 0) => (x == null ? 'n/a' : `${(x * 100).toFixed(digits)}%`);
const inr = (x: number | null) => (x == null ? 'n/a' : `₹${Math.round(x).toLocaleString('en-IN')}`);

const SIGNAL_LABEL: Record<string, string> = {
  page_visit: 'Visited info page', brochure_download: 'Downloaded brochure', registration_start: 'Started registration form',
  event_question_submitted: 'Asked a question', nurture_email_sent: 'Was sent nurture email', nurture_email_opened: 'Opened nurture email',
  nurture_email_clicked: 'Clicked nurture email', opted_out: 'Opted out of emails',
};
const signalLabel = (t: string) => SIGNAL_LABEL[t] ?? t;

// ============ Show-up by registration status (evidence for status leaks) ============
export interface StatusOutcome { status: string; registrations: number; attended: number; showRate: number | null }

/** For registrations in each status as of `asOf`, how many have a verified admission by `asOf`.
 * showRate is null until at least one verified external admission exists (nothing to measure yet). */
export function showUpByStatus(ds: Dataset, asOf: string): { measurable: boolean; byStatus: Record<string, StatusOutcome> } {
  const c = cutoffMs(asOf);
  const types = personTypes(ds);
  const ext = (p: any) => types.get(String(p)) === 'external';
  const visitors = new Set(ds.tables.checkins.filter(x => ts(x.occurred_at) <= c && x.result === 'admitted' && x.verification === 'verified' && ext(x.person_id)).map(x => String(x.person_id)));
  const measurable = visitors.size > 0;
  const st = statusAsOf(ds, asOf);
  const byStatus: Record<string, StatusOutcome> = {};
  for (const r of registrationsAsOf(ds, asOf).values()) {
    const s = st.get(r.registration_id)?.status ?? 'interested';
    const o = (byStatus[s] ??= { status: s, registrations: 0, attended: 0, showRate: null });
    o.registrations++;
    if (visitors.has(String(r.person_id))) o.attended++;
  }
  for (const o of Object.values(byStatus)) o.showRate = measurable && o.registrations ? o.attended / o.registrations : null;
  return { measurable, byStatus };
}

// ============ Leading indicators: which pre-event signals actually predict show-up ============
export interface SignalLift {
  signal: string; eventType: string;
  withSignal: { n: number; showRate: number | null }; without: { n: number; showRate: number | null };
  liftPP: number | null; verdict: 'predicts show-up' | 'predicts no-show' | 'no predictive value' | 'too few people to judge' | 'insufficient data' | 'not testable';
  /** why a signal can't be tested: every registrant did it, or none did (no comparison group) */
  untestable?: 'every registrant did this' | 'no registrant did this';
}

/** Compares show-up of registrants with vs without each pre-event engagement signal.
 * Uses only records at or before `asOf` (default: all data), so an earlier snapshot never sees later check-ins.
 * Returns [] when no verified external admission exists yet — there is nothing to measure against. */
export function signalLifts(ds: Dataset, asOf?: string, assumptions?: Partial<Assumptions>): SignalLift[] {
  const A = withDefaults(assumptions);
  const c = asOf ? cutoffMs(asOf) : Infinity;
  const types = personTypes(ds);
  const ext = (p: any) => types.get(String(p)) === 'external';
  const evMs = ts(ds.event.event_starts_at);
  const visitors = new Set(ds.tables.checkins.filter(x => ts(x.occurred_at) <= c && x.result === 'admitted' && x.verification === 'verified' && ext(x.person_id)).map(x => String(x.person_id)));
  if (!visitors.size) return [];
  const regPeople = [...new Set(ds.tables.registrations.filter(r => ts(r.registered_at) <= c && ext(r.person_id)).map(r => String(r.person_id)))];
  const pre = ds.tables.interactions.filter(i => ts(i.occurred_at) < evMs && ts(i.occurred_at) <= c);
  // signal list comes from the data: every engagement type that occurs before the event (known types first, in Field-guide order)
  const present = [...new Set(pre.map(i => String(i.event_type)))];
  const order = (t: string) => { const k = EVENT_TYPES.indexOf(t); return k < 0 ? EVENT_TYPES.length : k; };
  present.sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  return present.map(t => {
    const s = new Set(pre.filter(i => i.event_type === t).map(i => String(i.person_id)));
    const a = regPeople.filter(p => s.has(p)), b = regPeople.filter(p => !s.has(p));
    const rate = (xs: string[]) => (xs.length ? xs.filter(p => visitors.has(p)).length / xs.length : null);
    const ra = rate(a), rb = rate(b);
    const lift = ra != null && rb != null ? (ra - rb) * 100 : null;
    if (!b.length || !a.length) // no comparison group: not a weak result, simply not testable
      return { signal: signalLabel(t), eventType: t, withSignal: { n: a.length, showRate: ra }, without: { n: b.length, showRate: rb }, liftPP: null, verdict: 'not testable' as const, untestable: !b.length ? 'every registrant did this' as const : 'no registrant did this' as const };
    const verdict: SignalLift['verdict'] = lift == null ? 'insufficient data'
      : Math.min(a.length, b.length) < A.signalMinPeople ? 'too few people to judge'
      : Math.abs(lift) < A.signalNoiseFloorPP ? 'no predictive value' : lift > 0 ? 'predicts show-up' : 'predicts no-show';
    return { signal: signalLabel(t), eventType: t, withSignal: { n: a.length, showRate: ra }, without: { n: b.length, showRate: rb }, liftPP: lift, verdict };
  });
}

// ============ Leaks: people we already paid to reach, lost between stages ============
export interface Leak {
  key: 'form_abandon' | 'waitlist_stuck' | 'interested_stale' | 'cancelled' | 'gate_failure' | 'no_intent_confirmed' | 'confirmed_no_show';
  label: string; stage: string; count: number; why: string; suggestedAction: string;
  /** 'measured' = the why-text is backed by this data as of the date; 'hypothesis' = not yet measurable */
  evidence: 'measured' | 'hypothesis' | 'structural';
  byCampaign: Record<string, number>;
  /** first few affected people (for compact displays and the copilot, which gets no full person lists) */
  sample: LeakPerson[];
  /** every affected person (for the Diagnose screen's paged list) */
  people: LeakPerson[];
  /** campaign id that holds the most affected people (null if they are mostly unattributed) */
  topCampaignId: string | null;
}
export interface LeakPerson { person_id: string; person_name: string; campaign_id: string | null; campaign_name: string | null; detail: string }

export function leaks(ds: Dataset, asOf: string, assumptions?: Partial<Assumptions>): Leak[] {
  const A = withDefaults(assumptions);
  const c = cutoffMs(asOf);
  const types = personTypes(ds);
  const ext = (p: any) => types.get(String(p)) === 'external';
  const people = new Map(ds.tables.people.map(p => [String(p.person_id), p]));
  const camp = new Map(ds.tables.campaigns.map(x => [x.campaign_id, x.campaign_name]));
  const regByPerson = registrationsAsOf(ds, asOf);
  const regs = [...regByPerson.values()];
  const regPeople = new Set(regByPerson.keys());
  // same one-campaign-per-person attribution as the funnel
  const attr = attributionAsOf(ds, asOf, regByPerson);
  const cidOf = (pid: unknown) => attr.get(String(pid)) ?? null;
  const inter = ds.tables.interactions.filter(i => ts(i.occurred_at) <= c);
  const st = statusAsOf(ds, asOf);
  const days = eventDays(ds.event);
  const evEnd = days[days.length - 1] ?? istDate(ds.event.event_ends_at);
  const outcome = showUpByStatus(ds, asOf);
  const conf = outcome.byStatus.confirmed;
  const out: Leak[] = [];
  const mk = (key: Leak['key'], label: string, stage: string, why: string, evidence: Leak['evidence'], action: string, rows: { pid: string; cid: string | null; detail: string }[]): Leak => {
    const byCampaign: Record<string, number> = {};
    for (const r of rows) { const n = r.cid ? (camp.get(r.cid) || r.cid) : 'Unattributed'; byCampaign[n] = (byCampaign[n] || 0) + 1; }
    const all: LeakPerson[] = rows.map(r => ({ person_id: r.pid, person_name: people.get(r.pid)?.person_name ?? '', campaign_id: r.cid ?? null, campaign_name: r.cid ? camp.get(r.cid) ?? r.cid : null, detail: r.detail }));
    const byId: Record<string, number> = {};
    for (const r of rows) if (r.cid) byId[r.cid] = (byId[r.cid] || 0) + 1;
    const top = Object.entries(byId).sort((a, b) => b[1] - a[1])[0];
    return { key, label, stage, count: rows.length, why, evidence, suggestedAction: action, byCampaign, sample: all.slice(0, 25), people: all, topCampaignId: top ? top[0] : null };
  };
  /** "X% of <status> registrations attended vs Y% of confirmed" — or an honest "not measurable yet". */
  const statusEvidence = (status: string): { text: string; evidence: Leak['evidence'] } => {
    const o = outcome.byStatus[status];
    if (!outcome.measurable) return { text: `Show-up of ${status} registrations can't be measured yet: no verified admissions exist on or before ${asOf}.`, evidence: 'hypothesis' };
    if (!o || !o.registrations) return { text: `No registrations are ${status} at this date.`, evidence: 'measured' };
    return { text: `Measured to ${asOf}: ${o.attended} of ${o.registrations} ${status} registrations attended (${pct(o.showRate)})${conf?.registrations ? ` vs ${pct(conf.showRate)} of confirmed` : ''}.`, evidence: 'measured' };
  };

  // 1. Started the form, never finished (identified people only — anonymous starts can't be recovered)
  const starters = new Map<string, Row>();
  for (const i of inter) if (i.event_type === 'registration_start' && ext(i.person_id) && !regPeople.has(String(i.person_id))) starters.set(String(i.person_id), i);
  out.push(mk('form_abandon', 'Started registration, never finished', 'Gave details → Registered',
    'These people started the form after giving us an identity, so they can be contacted directly; anonymous form starts cannot.', 'structural',
    'Send a one-tap resume link (WhatsApp/SMS) within 24h; review form length.',
    [...starters.values()].map(i => ({ pid: String(i.person_id), cid: cidOf(i.person_id), detail: `form started ${istDate(i.occurred_at)}` }))));

  // 2-4. Registration status leaks
  const wl: any[] = [], stale: any[] = [], canc: any[] = [];
  for (const r of regs) {
    const h = st.get(r.registration_id); const s = h?.status ?? 'interested';
    const since = h ? istDate(h.effective_at) : istDate(r.registered_at);
    const d = daysBetween(since, asOf);
    if (s === 'waitlisted') wl.push({ pid: String(r.person_id), cid: cidOf(r.person_id), detail: `waitlisted since ${since} (${d}d)` });
    if (s === 'interested' && d >= A.staleUnconfirmedDays) stale.push({ pid: String(r.person_id), cid: cidOf(r.person_id), detail: `unconfirmed for ${d}d` });
    if (s === 'cancelled') canc.push({ pid: String(r.person_id), cid: cidOf(r.person_id), detail: `cancelled ${since}` });
  }
  const w = statusEvidence('waitlisted');
  const capChk = A.venueCapacityPerDay != null ? snapshot(ds, asOf, A).projection.capacity : null;
  const capText = capChk
    ? ` Venue capacity is set to ${capChk.perDay}/day (assumption); the ${capChk.basis} peak day${capChk.peakDate ? ` (${capChk.peakDate})` : ''} is ${capChk.peakDay}, so capacity ${capChk.binds ? 'binds' : 'does not bind'} on the ${capChk.basis} peak day.`
    : ' Venue capacity is not in the source data (set it in Settings), so whether capacity actually binds must be confirmed before keeping anyone waitlisted.';
  out.push(mk('waitlist_stuck', 'Stuck on waitlist', 'Registered → Confirmed',
    `${w.text}${capText}`, w.evidence,
    capChk ? (capChk.binds ? 'Capacity binds on the peak day: keep the waitlist, and move waitlisted people to the less busy day if there is one.' : 'Capacity does not bind: release the waitlist now (confirm and send the entry pass).')
      : 'Confirm venue capacity against projected peak-day attendance; release the waitlist if it does not bind.', wl));
  const iv = statusEvidence('interested');
  out.push(mk('interested_stale', `Registered but unconfirmed for ${A.staleUnconfirmedDays}+ days`, 'Registered → Confirmed',
    iv.text, iv.evidence, 'Confirmation nudge from the person who acquired them (ambassador / college coordinator).', stale));
  const hasReason = Object.keys(ds.tables.regHistory[0] ?? {}).some(k => /reason/i.test(k));
  const cv = statusEvidence('cancelled');
  out.push(mk('cancelled', 'Cancelled registrations', 'Registered → Confirmed',
    `${cv.text} ${hasReason ? '' : 'The source data has no cancellation-reason field, so why they cancelled is unknown.'}`.trim(), cv.evidence,
    'Add a one-question cancellation reason; offer a friend-transfer of the pass.', canc));

  // 5. Gate failures: external people with denied/pending scans and no verified admission
  const chk = ds.tables.checkins.filter(x => ts(x.occurred_at) <= c && ext(x.person_id));
  const admitted = new Set(chk.filter(x => x.result === 'admitted' && x.verification === 'verified').map(x => String(x.person_id)));
  const gate = new Map<string, Row>();
  for (const x of chk) if (!(x.result === 'admitted' && x.verification === 'verified') && !admitted.has(String(x.person_id))) gate.set(String(x.person_id), x);
  out.push(mk('gate_failure', 'Came but not let in (denied / pending / unverified scan)', 'Came → Let in',
    'A scan record means the person was at the gate. Losing them there is an operations failure, not a marketing one.', 'structural',
    'Staff a manual-verification desk; pre-verify IDs on WhatsApp the day before.',
    [...gate.values()].map(x => ({ pid: String(x.person_id), cid: cidOf(x.person_id), detail: `${x.result}/${x.verification} at ${String(x.occurred_at).slice(0, 16)}` }))));

  // 6. Once the event has started: confirmed registrants with NO check-in record at all (the funnel's
  //    Confirmed → Reached the gate loss). The why is correlational — the signals that differ between people who came
  //    and people who didn't (signalLifts) — and says plainly that the reason itself is not recorded.
  const evStart = days[0] ?? istDate(ds.event.event_starts_at);
  if (asOf >= evStart) {
    const anyCheckin = new Set(chk.map(x => String(x.person_id)));
    const confirmed = regs.filter(r => (st.get(r.registration_id)?.status ?? 'interested') === 'confirmed' && ext(r.person_id));
    const rows = confirmed.filter(r => !anyCheckin.has(String(r.person_id)))
      .map(r => ({ pid: String(r.person_id), cid: cidOf(r.person_id), detail: `confirmed, no check-in record by ${asOf}` }));
    const lifts = signalLifts(ds, asOf, A);
    const predictive = lifts.filter(l => l.verdict === 'predicts show-up').sort((a, b) => (b.liftPP ?? 0) - (a.liftPP ?? 0));
    const noValue = lifts.filter(l => l.verdict === 'no predictive value');
    const sig = (l: SignalLift) => `"${l.signal}" (${pct(l.withSignal.showRate)} came with it vs ${pct(l.without.showRate)} without)`;
    const why = `${rows.length} of ${confirmed.length} confirmed people had no check-in record by ${asOf}. `
      + (predictive.length ? `People who came differ from those who didn't in: ${predictive.slice(0, 3).map(sig).join('; ')}.` : 'No signal before the fest clearly separates people who came from those who didn\'t in this data.')
      + (noValue.length ? ` No difference: ${noValue.map(l => `"${l.signal}"`).join(', ')}.` : '')
      + ' These are correlates; why people stayed away is not recorded (no no-show reason field).';
    const target = predictive.length ? `confirmed people without "${predictive[0].signal}"` : 'confirmed people';
    out.push(mk('confirmed_no_show', 'Confirmed but never came (no-show)', 'Confirmed → Came', why, 'measured',
      `For the next event day or edition: a personal reminder from the person who acquired them 1–2 days before, starting with ${target}; ask no-shows one question (why) to learn the reason.`, rows));
  }

  // 7. Until the last event day ends: confirmed registrants not yet admitted, with no intent signal (no-show risk).
  //    Which signals count as "intent" is measured from check-ins to date when possible; otherwise it is a stated hypothesis.
  if (asOf < evEnd) {
    const lifts = signalLifts(ds, asOf, A);
    const predictive = lifts.filter(l => l.verdict === 'predicts show-up');
    const noValue = lifts.filter(l => l.verdict === 'no predictive value');
    let intentTypes: string[]; let why: string; let evidence: Leak['evidence'];
    const fmt = (l: SignalLift) => `"${l.signal}" ${l.liftPP! >= 0 ? '+' : ''}${l.liftPP!.toFixed(1)}pp (${pct(l.withSignal.showRate)} of ${l.withSignal.n} vs ${pct(l.without.showRate)} of ${l.without.n})`;
    if (predictive.length) {
      intentTypes = predictive.map(l => l.eventType);
      why = `Measured on check-ins to ${asOf}: registrants with ${predictive.map(fmt).join('; ')} showed up more often.`
        + (noValue.length ? ` No predictive value: ${noValue.map(l => `"${l.signal}" (${l.liftPP!.toFixed(1)}pp)`).join(', ')}.` : '');
      evidence = 'measured';
    } else {
      intentTypes = A.defaultIntentSignals;
      evidence = 'hypothesis';
      why = (lifts.length
        ? `Check-ins to ${asOf} show no engagement signal that clearly predicts who comes (${lifts.map(l => `"${l.signal}": ${l.verdict}`).join(', ')}).`
        : !outcome.measurable
          ? `No verified admissions exist on or before ${asOf}, so which signals predict who comes can't be measured yet.`
          : `No pre-event engagement records exist in this data, so which signals predict who comes can't be measured.`)
        + ` Using the assumed intent signals (${intentTypes.map(signalLabel).join(', ')}) — a hypothesis, editable in assumptions.`;
    }
    const intentSet = new Set(intentTypes);
    const intent = new Set(inter.filter(i => intentSet.has(String(i.event_type))).map(i => String(i.person_id)));
    const rows = regs.filter(r => (st.get(r.registration_id)?.status ?? 'interested') === 'confirmed' && !intent.has(String(r.person_id)) && !admitted.has(String(r.person_id)))
      .map(r => ({ pid: String(r.person_id), cid: cidOf(r.person_id), detail: `confirmed, not yet let in, none of: ${intentTypes.map(signalLabel).join(' / ')}` }));
    out.push(mk('no_intent_confirmed', 'Confirmed but no intent signal (no-show risk)', 'Confirmed → Came', why, evidence,
      'Target these with squad/plan-your-day content and reminders from their acquirer, not generic email.', rows));
  }
  return out;
}

// ============ Diagnosis + decision rules (thresholds come from the editable assumptions) ============
export interface Flag { campaign_id: string | null; campaign_name: string; severity: 'high' | 'medium' | 'info'; kind: string; message: string; evidence: string }
export interface Recommendation { campaign_id: string; campaign_name: string; decision: 'SCALE' | 'KEEP' | 'FIX' | 'STOP'; reasons: string[]; metricUsed: string; value: number | null; benchmark: number | null }

export function diagnose(s: Snapshot, assumptions?: Partial<Assumptions>): { flags: Flag[]; recommendations: Recommendation[]; bottleneck: { stage: string; rate: number | null; note: string }[] } {
  const A = withDefaults(assumptions ?? s.assumptions);
  const T0 = A.thresholds;
  const flags: Flag[] = [];
  const post = s.phase !== 'pre-event';
  // benchmark = campaigns with spend > 0 only (a campaign without spend has no cost to compare)
  const blended = post ? s.blended.cpv : s.blended.cpr;
  const metricName = post ? 'cost per visitor' : 'cost per registration';
  /** show-up / conversion / momentum problems — the non-cost evidence */
  const nonCostIssues = (c: CampaignMetrics): string[] => {
    const issues: string[] = [];
    if (post && c.showRate != null && c.showRate < T0.minShowRate) issues.push(`show-up only ${pct(c.showRate)} (confirmed who reached the gate)`);
    if (c.regRate != null && c.regRate < T0.minRegRate) issues.push(`identified→registered ${pct(c.regRate)} < ${pct(T0.minRegRate)}`);
    if (c.momentum != null && c.momentum <= T0.momentumDrop && !post) issues.push(`registrations down ${pct(-c.momentum)} window-on-window`);
    return issues;
  };
  const sentence = (x: string) => x[0].toUpperCase() + x.slice(1) + '.';
  const val = (c: CampaignMetrics) => (post ? c.cpv : c.cpr);

  const recs: Recommendation[] = s.campaigns.map(c => {
    const v = val(c); const reasons: string[] = []; let decision: Recommendation['decision'] = 'KEEP';
    const rec = () => ({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, decision, reasons, metricUsed: metricName, value: v, benchmark: blended });
    if (c.spend <= 0 && c.registered === 0) { reasons.push('No spend and no registrations yet.'); return rec(); }

    if (c.spend <= 0) {
      // No cost → cost rules cannot apply. Decide on show-up / conversion only; SCALE here means effort, not budget.
      reasons.push('No spend recorded: cost per outcome is not available, so the cost rules do not apply; decided on show-up and registration only.');
      const issues = nonCostIssues(c);
      if (issues.length) { decision = 'FIX'; reasons.push(...issues.map(sentence)); }
      else if (post && c.showRate != null && c.showRate >= T0.goodShowRate && c.regRate != null && c.regRate >= T0.minRegRate) {
        decision = 'SCALE';
        reasons.push(`Show-up ${pct(c.showRate)} ≥ ${pct(T0.goodShowRate)} and gave details → registered ${pct(c.regRate)} ≥ ${pct(T0.minRegRate)}.`,
          'Invest more effort (people, partners); there is no cost-per-visitor evidence yet to justify a budget.');
      } else reasons.push(post ? `Show-up ${pct(c.showRate)}, gave details → registered ${pct(c.regRate)}: within normal range.` : `Gave details → registered ${pct(c.regRate)}; show-up can't be seen before the fest.`);
      return rec();
    }

    const ratio = v != null && blended ? v / blended : null;
    if (ratio != null && ratio >= T0.stopCostRatio && (!post || (c.showRate ?? 1) < T0.minShowRate)) {
      decision = 'STOP'; reasons.push(`${metricName} ${inr(v)} is ${ratio.toFixed(1)}× the average ${inr(blended)} across paid campaigns.`);
      if (post) reasons.push(`Only ${pct(c.showRate)} of its confirmed people reached the gate (floor ${pct(T0.minShowRate)}).`);
    } else if (ratio != null && ratio <= T0.scaleCostRatio && (!post || (c.showRate ?? 0) >= T0.goodShowRate)) {
      decision = 'SCALE'; reasons.push(`${metricName} ${inr(v)} is ${ratio.toFixed(2)}× the average across paid campaigns — among the cheapest.`);
      if (post) reasons.push(`Show-up ${pct(c.showRate)} ≥ ${pct(T0.goodShowRate)}.`);
    } else {
      const issues = nonCostIssues(c);
      if (ratio != null && ratio > T0.fixCostRatio) issues.push(`${metricName} ${ratio.toFixed(1)}× the average`);
      if (v == null) issues.push(`spend ${inr(c.spend)} with no ${post ? 'visitors' : 'registrations'} to show for it`);
      if (issues.length) { decision = 'FIX'; reasons.push(...issues.map(sentence)); }
      else reasons.push(`Within normal range (${metricName} ${inr(v)}, ${ratio?.toFixed(2) ?? 'n/a'}× the average).`);
    }
    return rec();
  });

  for (const c of s.campaigns) {
    if (c.spend <= 0)
      flags.push({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, severity: 'info', kind: 'no spend recorded', message: `${c.campaign_name}: no spend recorded — cost metrics are not available.`,
        evidence: `Net spend to date ${inr(c.spend)}; ${c.registered} registration(s), ${c.visitors} verified visitor(s). Excluded from the average cost across paid campaigns.` });
    if (post && c.showRate != null && c.showRate < T0.minShowRate)
      flags.push({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, severity: 'high', kind: 'show-up bottleneck', message: `${c.campaign_name}: ${pct(1 - c.showRate)} of its confirmed people never reached the gate.`, evidence: `${c.funnel.reachedGate}/${c.funnel.confirmed} confirmed reached the gate (show-up ${pct(c.showRate)}).` });
    if (c.regRate != null && c.regRate < T0.minRegRate && c.identified >= T0.minIdentifiedForFlag)
      flags.push({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, severity: 'medium', kind: 'conversion bottleneck', message: `${c.campaign_name}: people who gave details are not registering.`, evidence: `${c.registered}/${c.identified} who gave details registered (${pct(c.regRate)}).` });
    if (!post && c.momentum != null && c.momentum <= T0.momentumDrop && c.regsPrev7 >= T0.minPrevRegsForMomentumFlag)
      flags.push({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, severity: 'medium', kind: 'momentum drop', message: `${c.campaign_name}: registrations slowing.`, evidence: `${c.regsLast7} in the last ${A.momentumWindowDays} days vs ${c.regsPrev7} in the ${A.momentumWindowDays} days before.` });
    const v = val(c);
    if (v != null && blended && v / blended >= T0.inefficientCostRatio)
      flags.push({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, severity: 'high', kind: 'inefficient spend', message: `${c.campaign_name}: expensive per outcome.`, evidence: `${metricName} ${inr(v)} vs the average ${inr(blended)}; ${pct(c.spendShare)} of spend.` });
  }
  // budget pacing
  const ev0 = s.series[0]?.date; const evStart = s.eventDays[0] ?? istDate(s.event.event_starts_at);
  if (s.totals.budget === 0 && s.totals.spend > 0)
    flags.push({ campaign_id: null, campaign_name: 'All campaigns', severity: 'high', kind: 'budget pacing', message: 'Spend recorded against a zero approved budget.', evidence: `${inr(s.totals.spend)} spent; the target version in force approves ${inr(0)}.` });
  if (s.totals.budget != null && s.totals.budget > 0 && ev0) {
    const elapsed = Math.min(1, daysBetween(ev0, s.asOf) / Math.max(1, daysBetween(ev0, evStart)));
    const used = s.totals.spend / s.totals.budget;
    if (used - elapsed > T0.budgetOverPacePP) flags.push({ campaign_id: null, campaign_name: 'All campaigns', severity: 'medium', kind: 'budget pacing', message: 'Spend is running ahead of the calendar.', evidence: `${pct(used)} of budget used with ${pct(elapsed)} of the campaign window elapsed.` });
  }
  // goal pacing
  const p = s.projection;
  if (p.goalVisitors && p.projectedVisitors < p.goalVisitors)
    flags.push({ campaign_id: null, campaign_name: 'All campaigns', severity: 'high', kind: 'goal gap', message: `${p.basis === 'actual' ? (s.phase === 'event-days' ? 'Visitor goal not yet reached' : 'Visitor goal missed') : 'Projected to miss visitor goal'} by ${(p.goalVisitors - p.projectedVisitors).toLocaleString('en-IN')}.`, evidence: `${p.basis === 'actual' ? 'Actual' : 'Projected'} ${p.projectedVisitors.toLocaleString('en-IN')} vs goal ${p.goalVisitors.toLocaleString('en-IN')}.` });

  const T = s.totals;
  const bottleneck = [
    { stage: 'Gave details → Registered', rate: T.regRate, note: 'identity captured to completed registration' },
    { stage: 'Registered → Confirmed', rate: T.registered ? T.confirmed / T.registered : null, note: 'latest status as of date' },
    { stage: 'Confirmed → Reached the gate (show-up)', rate: T.showRate, note: post ? 'any check-in record' : 'not observable before the event' },
  ];
  const order = { high: 0, medium: 1, info: 2 } as const;
  flags.sort((a, b) => order[a.severity] - order[b.severity]);
  return { flags, recommendations: recs, bottleneck };
}

// ============ Budget reallocation simulator ============
export interface ChannelElasticity { channel: string; e: number; source: 'channel' | 'default'; campaigns: string[] }

/** Saturation assumption for every channel present in the active data (unknown channels fall back to the default). */
export function elasticityTable(s: Snapshot, assumptions?: Partial<Assumptions>): ChannelElasticity[] {
  const A = withDefaults(assumptions ?? s.assumptions);
  const by = new Map<string, string[]>();
  for (const c of s.campaigns) { const k = String(c.channel); if (!by.has(k)) by.set(k, []); by.get(k)!.push(c.campaign_name); }
  return [...by.entries()].map(([channel, campaigns]) => ({ channel, ...elasticityFor(channel, A), campaigns }));
}

export interface SimResult {
  from: string; to: string; amount: number;
  /** null when the model has no basis to estimate (e.g. receiving campaign has no spend to extrapolate from) */
  visitorsLost: number | null; visitorsGained: number | null; net: number | null;
  explanation: string[]; warning?: string;
}

/** Diminishing returns: outcomes scale as spend^(1/(1+e)) around each campaign's observed point. */
export function simulateReallocation(s: Snapshot, fromId: string, toId: string, amount: number, assumptions?: Partial<Assumptions>): SimResult {
  const A = withDefaults(assumptions ?? s.assumptions);
  const find = (id: string) => s.campaigns.find(c => c.campaign_id === id || c.campaign_name.toLowerCase() === String(id).toLowerCase());
  const f = find(fromId), t = find(toId);
  if (!f || !t) throw new Error(`Unknown campaign: ${!f ? fromId : toId}. Known: ${s.campaigns.map(c => `${c.campaign_id} (${c.campaign_name})`).join(', ')}`);
  const post = s.phase !== 'pre-event';
  const outcome = (c: CampaignMetrics) => (post ? c.visitors : c.confirmed * A.expectedShowRate);
  const ef = elasticityFor(f.channel, A), et = elasticityFor(t.channel, A);
  const resp = (c: CampaignMetrics, e: number, spend: number) => outcome(c) * Math.pow(Math.max(0, spend) / c.spend, 1 / (1 + e));
  const req = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const amt = Math.min(req, Math.max(0, f.spend));
  const warnings: string[] = [];
  if (req > f.spend) warnings.push(`Only ${inr(Math.max(0, f.spend))} is spent on ${f.campaign_name}; capped the move at that.`);
  if (f.campaign_id === t.campaign_id) warnings.push('Source and destination are the same campaign.');
  const lost = f.spend > 0 ? outcome(f) - resp(f, ef.e, f.spend - amt) : 0;
  let gained: number | null;
  if (t.spend > 0) gained = resp(t, et.e, t.spend + amt) - outcome(t);
  else { gained = null; warnings.push(`${t.campaign_name} has no spend recorded, so there is no observed cost-to-outcome point to extrapolate from; the gain cannot be estimated from this data.`); }

  const defaults = elasticityTable(s, A).filter(x => x.source === 'default');
  const basis = post ? 'actual visitors' : `confirmed × ${pct(A.expectedShowRate)} assumed show-up`;
  return {
    from: f.campaign_name, to: t.campaign_name, amount: amt,
    visitorsLost: Math.round(lost), visitorsGained: gained == null ? null : Math.round(gained), net: gained == null ? null : Math.round(gained - lost),
    explanation: [
      `Basis: ${basis} per campaign at current spend (${f.campaign_name}: ${inr(f.spend)}, ${t.campaign_name}: ${inr(t.spend)}).`,
      `Diminishing returns (assumption): outcome ∝ spend^(1/(1+e)); e = ${ef.e} for ${f.campaign_name} [${f.channel}, ${ef.sourceLabel}], e = ${et.e} for ${t.campaign_name} [${t.channel}, ${et.sourceLabel}].`,
      defaults.length ? `Channels with no specific saturation assumption use the default e = ${A.elasticity.default}: ${defaults.map(d => d.channel).join(', ')}.` : 'Every channel in the data has a specific saturation assumption.',
      'This is a planning estimate, not a causal measurement — confirm with a 1–2 week holdout test before moving the full amount.',
    ],
    warning: warnings.length ? warnings.join(' ') : undefined,
  };
}

export function fullSnapshot(ds: Dataset, asOf: string, A?: Partial<Assumptions>) {
  const s = snapshot(ds, asOf, A);
  return { s, d: diagnose(s), leaks: leaks(ds, asOf, s.assumptions) };
}
