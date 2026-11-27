// Settings — the growth lead's assumptions and decision rules (presentation only: keys, values and behaviour unchanged).
// Under the clutter budget: one centred column, 5 visible rows (Event, Forecast, Decision rules), everything else in a
// collapsed "Advanced". Each row = plain label + one short hint on the left, a compact control on the right; the long
// explanation and its source live in the "i" tooltip. The save bar appears only when something changed.
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { ASSUMPTION_META, DEFAULT_ASSUMPTIONS, validateAssumptions, withDefaults, type Assumptions, type Thresholds } from '../engine/config';
import { EVENT_TYPES } from '../engine/schema';
import type { Actions, AppState } from '../state/useApp';
import { PlanEditor } from './PlanEditor';
import { Info } from '../ui/Layout';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const meta = (key: string) => ASSUMPTION_META.find(m => m.key === key);

/** which field a validation message belongs to (by the subject the validator uses), so the error shows under its control */
const MESSAGE_FIELD: [RegExp, string][] = [
  [/^Expected show-up rate/, 'expectedShowRate'], [/^Walk-in share/, 'walkinShare'], [/^Run-rate window/, 'paceWindowDays'], [/^Momentum window/, 'momentumWindowDays'],
  [/^Stale "interested"/, 'staleUnconfirmedDays'], [/^Minimum group size/, 'signalMinPeople'], [/^Bottleneck minimum/, 'bottleneckMinPeople'],
  [/^Signal noise floor/, 'signalNoiseFloorPP'], [/^Venue capacity/, 'venueCapacityPerDay'], [/^SCALE cost ratio/, 'thresholds.stopCostRatio'],
  [/^Show-up floor/, 'thresholds.minShowRate'], [/^Momentum drop/, 'thresholds.momentumDrop'], [/^Budget over-pace/, 'thresholds.budgetOverPacePP'],
  [/^Saturation/, 'elasticity.default'],
  ...(['minShowRate', 'goodShowRate', 'minRegRate', 'scaleCostRatio', 'stopCostRatio', 'fixCostRatio', 'inefficientCostRatio', 'minIdentifiedForFlag', 'minPrevRegsForMomentumFlag']
    .map(k => [new RegExp(`^${k} `), `thresholds.${k}`] as [RegExp, string])),
];
const fieldFor = (e: string) => MESSAGE_FIELD.find(([re]) => re.test(e))?.[1] ?? null;
/** the message under a control, in plain words: "Must be between 0% and 100%." */
const plainError = (e: string) => e.replace(/^.*? must /, 'Must ').replace(/SCALE cost ratio/g, 'the Invest more ratio').replace(/STOP cost ratio/g, 'Stop ratio').replace(/show-up/gi, 'show-up').replace(/SCALE/g, 'invest more');
const ErrorsCtx = createContext<string[]>([]);

/** Plain labels and ≤ 12-word hints for the rows; the full "why" (with sources) stays in ASSUMPTION_META → tooltip. */
const ROW: Record<string, { label: string; hint: string; unit?: string }> = {
  venueCapacityPerDay: { label: 'Venue capacity per day', hint: 'Empty = no limit (the 2026 plan cap is under Advanced)', unit: 'people' },
  expectedShowRate: { label: 'Expected show-up before the fest', hint: 'Used for projections until check-ins exist', unit: '%' },
  walkinShare: { label: 'Walk-ins', hint: 'As a share of registered visitors, before the fest', unit: '%' },
  paceWindowDays: { label: 'Run-rate window', hint: 'Days averaged to project registrations and spend', unit: 'days' },
  momentumWindowDays: { label: 'Momentum window', hint: 'Last N days compared with the N before', unit: 'days' },
  staleUnconfirmedDays: { label: 'Unconfirmed registration counts as stale after', hint: 'Listed as a problem on Diagnose', unit: 'days' },
  signalMinPeople: { label: 'Signal: minimum group size', hint: 'Smaller groups are shown but not judged', unit: 'people' },
  signalNoiseFloorPP: { label: 'Signal: noise floor', hint: 'Smaller differences count as "no difference"', unit: 'pts' },
  bottleneckMinPeople: { label: 'Best channel: minimum people at a step', hint: 'A tiny campaign cannot set the "best rate"', unit: 'people' },
  'thresholds.fixCostRatio': { label: 'Fix when cost is above', hint: '× the average cost across paid campaigns', unit: '×' },
  'thresholds.inefficientCostRatio': { label: 'Flag spend as inefficient at', hint: '× the average cost across paid campaigns', unit: '×' },
  'thresholds.goodShowRate': { label: 'Show-up needed to invest more', hint: 'Together with a low cost', unit: '%' },
  'thresholds.minRegRate': { label: 'Gave details → registered floor', hint: 'Below this, a campaign is flagged', unit: '%' },
  'thresholds.momentumDrop': { label: 'Momentum drop trigger', hint: 'Change in registrations, window on window', unit: '%' },
  'thresholds.budgetOverPacePP': { label: 'Budget over-pace tolerance', hint: 'Budget used minus share of the calendar elapsed', unit: '%' },
  'thresholds.minIdentifiedForFlag': { label: 'Minimum people for a registration flag', hint: 'Avoids flagging tiny campaigns', unit: 'people' },
  'thresholds.minPrevRegsForMomentumFlag': { label: 'Minimum registrations for a momentum flag', hint: 'Avoids flagging tiny campaigns', unit: 'people' },
  'thresholds.minShowRate': { label: 'Fix when show-up is below', hint: 'Also shades the Channels chart', unit: '%' },
  'thresholds.scaleCostRatio': { label: 'Invest more below', hint: '', unit: '×' },
  'thresholds.stopCostRatio': { label: 'Stop above', hint: '', unit: '×' },
  'elasticity.default': { label: 'Saturation for channels without their own value', hint: 'Budget simulator only; higher = saturates faster', unit: 'e' },
};
/** Intent signals in human words (never raw keys). */
const SIGNAL: Record<string, string> = {
  page_visit: 'Visited the info page', brochure_download: 'Downloaded the brochure', registration_start: 'Started the form',
  event_question_submitted: 'Asked a question', nurture_email_sent: 'Was sent a reminder email', nurture_email_opened: 'Opened a reminder email',
  nurture_email_clicked: 'Clicked a reminder email', opted_out: 'Unsubscribed',
};

function NumInput({ k, value, onChange, pct, step = 1, signed, unit }: { k: string; value: number; onChange: (v: number) => void; pct?: boolean; step?: number; signed?: boolean; unit?: string }) {
  const shown = pct ? Math.round(value * 1000) / 10 : value;
  return (
    <span className="set-ctl">
      <input className="num" type="number" step={step} min={signed ? undefined : 0} value={Number.isFinite(shown) ? shown : ''} aria-label={ROW[k]?.label ?? k}
        onChange={e => onChange(e.target.value === '' ? NaN : pct ? Number(e.target.value) / 100 : Number(e.target.value))} data-testid={`set-${k}`} />
      {unit && <span className="unit">{unit}</span>}
    </span>
  );
}

/** One setting row: label + hint left (the "i" holds the long explanation), control right, error under the control. */
function Row({ k, label, hint, children, errKeys = [k], testid }: { k: string; label?: string; hint?: string; children: ReactNode; errKeys?: string[]; testid?: string }) {
  const errs = useContext(ErrorsCtx).filter(e => errKeys.includes(fieldFor(e) ?? ''));
  const why = errKeys.map(x => meta(x)?.why).filter(Boolean).join(' ');
  return (
    <div className={`set-row ${errKeys.length > 1 ? 'pair-row' : ''}`} data-testid={testid ?? `row-${k}`}>
      <div className="set-text">
        <div className="set-label">{label ?? ROW[k]?.label ?? meta(k)?.label ?? k}{why && <Info text={why} />}</div>
        {(hint ?? ROW[k]?.hint) && <div className="set-hint">{hint ?? ROW[k]?.hint}</div>}
      </div>
      <div className="set-right">
        <div className="set-controls">{children}</div>
        {errs.map(e => <div key={e} className="field-error" data-testid={`err-${fieldFor(e)}`}>{plainError(e)}</div>)}
      </div>
    </div>
  );
}

export function Settings({ st, actions }: { st: AppState; actions: Actions }) {
  const saved = st.ws.assumptions;
  const [a, setA] = useState<Assumptions>(() => clone(withDefaults(saved)));
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const dirty = JSON.stringify(a) !== JSON.stringify(withDefaults(saved));
  const errors = useMemo(() => validateAssumptions(a), [a]);

  const channels = useMemo(() => [...new Set([...st.ds.tables.campaigns.map(c => String(c.channel)), ...Object.keys(a.elasticity.byChannel), ...a.personas.flatMap(p => p.channels)])].sort(), [st.ds, a]);
  const present = new Set(st.ds.tables.campaigns.map(c => String(c.channel)));
  const eventTypes = useMemo(() => [...new Set([...EVENT_TYPES, ...st.ds.tables.interactions.map(i => String(i.event_type)), ...a.defaultIntentSignals])], [st.ds, a.defaultIntentSignals]);
  const set = (fn: (x: Assumptions) => void) => { setMsg(null); setA(prev => { const n = clone(prev); fn(n); return n; }); };
  const num = (k: string, value: number, apply: (x: Assumptions, v: number) => void, o: { pct?: boolean; step?: number; signed?: boolean } = {}) =>
    <NumInput k={k} value={value} pct={o.pct} step={o.step ?? (o.pct ? 1 : 1)} signed={o.signed} unit={ROW[k]?.unit} onChange={v => set(x => apply(x, v))} />;
  const T = (k: keyof Thresholds, pct = false, step = 0.05) => (
    <Row key={k} k={`thresholds.${k}`}>{num(`thresholds.${k}`, a.thresholds[k], (x, v) => { x.thresholds[k] = v; }, { pct, step: pct ? 1 : step, signed: k === 'momentumDrop' })}</Row>);

  const save = () => {
    if (errors.length) { setMsg({ kind: 'err', text: 'Fix the fields marked in red first.' }); return; }
    actions.mutateWs(w => ({ ...w, assumptions: clone(a), activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: 'Assumptions / decision rules updated in Settings.' }] }));
    setMsg({ kind: 'ok', text: 'Saved. Every screen and the Copilot now use these values.' });
  };
  const reset = () => {
    if (!confirm('Reset every estimate and rule (including saturation and persona mapping) to the defaults?')) return;
    const d = clone(DEFAULT_ASSUMPTIONS);
    setA(d);
    actions.mutateWs(w => ({ ...w, assumptions: d, activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: 'Assumptions reset to defaults.' }] }));
    setMsg({ kind: 'ok', text: 'Reset to defaults and saved.' });
  };
  const unplaced = errors.filter(e => !fieldFor(e)).map(plainError);

  return (
    <ErrorsCtx.Provider value={errors}>
      <div className={`settings-page ${dirty ? 'has-bar' : ''}`} data-testid="settings-page">
        <div className="page-head"><h2>Settings</h2></div>
        <p className="settings-lede">These are estimates and rules, not data. Changes apply to every screen and the Copilot.</p>

        <section className="set-section">
          <h3>Event</h3>
          <Row k="venueCapacityPerDay">{num('venueCapacityPerDay', a.venueCapacityPerDay ?? NaN, (x, v) => { x.venueCapacityPerDay = Number.isFinite(v) ? v : null; }, { step: 50 })}</Row>
        </section>

        <section className="set-section">
          <h3>Forecast</h3>
          <Row k="expectedShowRate">{num('expectedShowRate', a.expectedShowRate, (x, v) => { x.expectedShowRate = v; }, { pct: true })}</Row>
          <Row k="walkinShare">{num('walkinShare', a.walkinShare, (x, v) => { x.walkinShare = v; }, { pct: true })}</Row>
        </section>

        <section className="set-section">
          <h3>Decision rules</h3>
          <Row k="decision-cost" testid="row-decision-cost" label="Cost rule" hint="Versus the average cost per visitor"
            errKeys={['thresholds.scaleCostRatio', 'thresholds.stopCostRatio']}>
            <span className="set-pair"><span className="unit">Invest more below</span>{num('thresholds.scaleCostRatio', a.thresholds.scaleCostRatio, (x, v) => { x.thresholds.scaleCostRatio = v; }, { step: 0.05 })}</span>
            <span className="set-pair"><span className="unit">Stop above</span>{num('thresholds.stopCostRatio', a.thresholds.stopCostRatio, (x, v) => { x.thresholds.stopCostRatio = v; }, { step: 0.05 })}</span>
          </Row>
          <Row k="thresholds.minShowRate">
            {num('thresholds.minShowRate', a.thresholds.minShowRate, (x, v) => { x.thresholds.minShowRate = v; }, { pct: true })}
          </Row>
        </section>

        <details className="more set-advanced" data-testid="settings-advanced">
          <summary data-testid="details-settings-advanced">Advanced</summary>
          <div className="more-body">
            <section className="set-section" data-testid="settings-plan">
              <h3>2026 plan<Info text="Team inputs from the Part 1 plan (src/config/plan-2026.json). Editing them moves the plan cards, pace, guardrails and bet flags only — never a campaign decision." /></h3>
              <PlanEditor st={st} actions={actions} />
            </section>
            <section className="set-section">
              <h3>Forecast and signals</h3>
              <Row k="paceWindowDays">{num('paceWindowDays', a.paceWindowDays, (x, v) => { x.paceWindowDays = v; })}</Row>
              <Row k="momentumWindowDays">{num('momentumWindowDays', a.momentumWindowDays, (x, v) => { x.momentumWindowDays = v; })}</Row>
              <Row k="staleUnconfirmedDays">{num('staleUnconfirmedDays', a.staleUnconfirmedDays, (x, v) => { x.staleUnconfirmedDays = v; })}</Row>
              <Row k="signalMinPeople">{num('signalMinPeople', a.signalMinPeople, (x, v) => { x.signalMinPeople = v; })}</Row>
              <Row k="signalNoiseFloorPP">{num('signalNoiseFloorPP', a.signalNoiseFloorPP, (x, v) => { x.signalNoiseFloorPP = v; }, { step: 0.5 })}</Row>
              <Row k="bottleneckMinPeople">{num('bottleneckMinPeople', a.bottleneckMinPeople, (x, v) => { x.bottleneckMinPeople = v; }, { step: 5 })}</Row>
            </section>
            <section className="set-section">
              <h3>More decision rules and flags</h3>
              {T('fixCostRatio')}{T('inefficientCostRatio')}{T('goodShowRate', true)}{T('minRegRate', true)}{T('momentumDrop', true)}{T('budgetOverPacePP', true)}
              {T('minIdentifiedForFlag', false, 1)}{T('minPrevRegsForMomentumFlag', false, 1)}
            </section>
            <section className="set-section">
              <h3>Intent signals<Info text={meta('defaultIntentSignals')?.why ?? ''} /></h3>
              <p className="set-hint">Used to judge who will come before show-up can be measured.</p>
              <div className="set-checks" data-testid="intent-signals">{eventTypes.map(t => (
                <label key={t} title={t}>
                  <input type="checkbox" checked={a.defaultIntentSignals.includes(t)} onChange={e => set(x => { x.defaultIntentSignals = e.target.checked ? [...x.defaultIntentSignals, t] : x.defaultIntentSignals.filter(y => y !== t); })} />
                  {SIGNAL[t] ?? t.replace(/_/g, ' ')}
                </label>))}</div>
            </section>
            <section className="set-section" data-testid="settings-elasticity">
              <h3>Budget simulator saturation<Info text={`${meta('elasticity.byChannel')?.why ?? ''} Outcome ∝ spend^(1/(1+e)); higher e saturates faster.`} /></h3>
              <Row k="elasticity.default">{num('elasticity.default', a.elasticity.default, (x, v) => { x.elasticity.default = v; }, { step: 0.05 })}</Row>
              <Row k="elasticity.byChannelSource" label="Source of the per-channel values" hint="Shown next to each estimate">
                <input className="text-sm" value={a.elasticity.byChannelSource} onChange={e => set(x => { x.elasticity.byChannelSource = e.target.value; })} /></Row>
              {channels.map(ch => (
                <Row key={ch} k={`elasticity-${ch}`} label={ch} hint={!present.has(ch) ? 'Not in this dataset' : a.elasticity.byChannel[ch] == null ? 'Uses the default' : undefined} errKeys={[]}>
                  <span className="set-ctl"><input className="num" type="number" step={0.05} min={0} placeholder={String(a.elasticity.default)} value={a.elasticity.byChannel[ch] ?? ''} aria-label={`Saturation for ${ch}`}
                    onChange={e => set(x => { if (e.target.value === '') delete x.elasticity.byChannel[ch]; else x.elasticity.byChannel[ch] = Number(e.target.value); })} data-testid={`elasticity-${ch}`} /><span className="unit">e</span></span>
                </Row>))}
            </section>
            <section className="set-section" data-testid="settings-personas">
              <h3>Persona mapping<Info text={`${meta('personas')?.why ?? ''} Channels in no persona show as "Unmapped" on Channels — never dropped. A channel ticked in two personas counts in the first one.`} /></h3>
              {a.personas.map((p, i) => (
                <div className="set-row persona-row" key={i}>
                  <div className="set-text"><input className="text-sm" value={p.name} aria-label="Persona name" onChange={e => set(x => { x.personas[i].name = e.target.value; })} /></div>
                  <div className="set-right">
                    {p.walkIns ? <span className="set-hint">Walk-ins and other visitors with no campaign</span> : (
                      <div className="set-checks">{channels.map(ch => (
                        <label key={ch}><input type="checkbox" checked={p.channels.includes(ch)} onChange={e => set(x => { x.personas[i].channels = e.target.checked ? [...x.personas[i].channels, ch] : x.personas[i].channels.filter(c => c !== ch); })} data-testid={`persona-${i}-${ch}`} />
                          {ch}{!present.has(ch) && <span className="set-hint"> (absent)</span>}</label>))}
                        <button className="btn link-quiet" onClick={() => set(x => { x.personas.splice(i, 1); })}>Remove</button></div>)}
                  </div>
                </div>))}
              <button className="btn link-quiet" onClick={() => set(x => { x.personas.splice(x.personas.findIndex(p => p.walkIns) >= 0 ? x.personas.findIndex(p => p.walkIns) : x.personas.length, 0, { name: `Persona ${x.personas.length + 1}`, channels: [] }); })}>Add persona</button>
            </section>
            <div className="set-reset"><button className="btn link-quiet" onClick={reset} data-testid="settings-reset">Reset to defaults</button></div>
          </div>
        </details>

        {msg && <div className={`msg ${msg.kind}`} data-testid="settings-msg">{msg.text}</div>}
        {unplaced.length > 0 && <div className="msg err">{unplaced.map(e => <div key={e}>{e}</div>)}</div>}
        {dirty && (
          <div className="settings-bar" data-testid="settings-bar">
            <span className="set-hint">Unsaved changes</span>
            <span className="spacer" />
            <button className="btn" onClick={() => { setA(clone(withDefaults(saved))); setMsg(null); }} data-testid="settings-discard">Discard</button>
            <button className="btn primary" onClick={save} data-testid="settings-save">Save</button>
          </div>)}
      </div>
    </ErrorsCtx.Provider>
  );
}
