// Settings — the growth lead's assumptions and decision rules. Everything here is an ASSUMPTION, saved in the workspace;
// every screen recomputes from it. Nothing here changes the data.
import { createContext, useContext, useMemo, useState } from 'react';
import { ASSUMPTION_META, DEFAULT_ASSUMPTIONS, validateAssumptions, withDefaults, type Assumptions, type Thresholds } from '../engine/config';
import { EVENT_TYPES } from '../engine/schema';
import type { Actions, AppState } from '../state/useApp';
import { Mark } from '../ui/Num';
import { Details } from '../ui/Layout';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const meta = (key: string) => ASSUMPTION_META.find(m => m.key === key);

/** which field label a validation message belongs to ("Run-rate window must be …" → "Run-rate window") */
const fieldFor = (e: string) => { const subj = e.split(/ must | between /)[0].toLowerCase(); return ASSUMPTION_META.find(m => m.label.toLowerCase().startsWith(subj) || subj.startsWith(m.label.toLowerCase().replace(/ \(.*$/, '')))?.key ?? null; };
const ErrorsCtx = createContext<string[]>([]);

function Field({ k, value, onChange, pct, step = 1, signed }: { k: string; value: number; onChange: (v: number) => void; pct?: boolean; step?: number; signed?: boolean }) {
  const m = meta(k);
  const err = useContext(ErrorsCtx).find(e => fieldFor(e) === k);
  const shown = pct ? Math.round(value * 1000) / 10 : value;
  return (
    <label title={m?.why}>
      <span>{m?.label ?? k} <Mark kind="assumption" note={m?.why} /></span>
      <span className="row" style={{ gap: 4 }}>
        <input className="num" type="number" step={step} min={signed ? undefined : 0} value={Number.isFinite(shown) ? shown : ''} style={{ width: 110 }}
          onChange={e => onChange(e.target.value === '' ? NaN : pct ? Number(e.target.value) / 100 : Number(e.target.value))} data-testid={`set-${k}`} />
        {pct && <span className="hint">%</span>}
      </span>
      {err && <span className="field-error" data-testid={`err-${k}`}>{err}</span>}
      {m?.why && <span className="sub">{m.why}</span>}
    </label>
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
  const set = (fn: (x: Assumptions) => void) => setA(prev => { const n = clone(prev); fn(n); return n; });
  const T = (k: keyof Thresholds, pct = false, step = 0.05) => <Field key={k} k={`thresholds.${k}`} value={a.thresholds[k]} pct={pct} step={pct ? 1 : step} signed={k === 'momentumDrop'} onChange={v => set(x => { x.thresholds[k] = v; })} />;

  const save = () => {
    if (errors.length) { setMsg({ kind: 'err', text: 'Fix the problems listed above first.' }); return; }
    actions.mutateWs(w => ({ ...w, assumptions: clone(a), activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: 'Assumptions / decision rules updated in Settings.' }] }));
    setMsg({ kind: 'ok', text: 'Saved. Every screen now uses these assumptions.' });
  };
  const reset = () => {
    if (!confirm('Reset every assumption, threshold, elasticity and persona mapping to the defaults?')) return;
    const d = clone(DEFAULT_ASSUMPTIONS);
    setA(d);
    actions.mutateWs(w => ({ ...w, assumptions: d, activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: 'Assumptions reset to defaults.' }] }));
    setMsg({ kind: 'ok', text: 'Reset to defaults and saved.' });
  };

  return (
    <ErrorsCtx.Provider value={errors}>
      <div className="page-head">
        <h2>Settings</h2>
        <p>Assumptions and decision rules <Mark kind="assumption" /> — not facts from the data. Saved in this dataset’s workspace; every screen and the copilot use them.</p>
      </div>
      <div className="panel">
        <header><h3>Projection &amp; signals</h3></header>
        <div className="form-grid settings-grid">
          <Field k="expectedShowRate" value={a.expectedShowRate} pct onChange={v => set(x => { x.expectedShowRate = v; })} />
          <Field k="walkinShare" value={a.walkinShare} pct onChange={v => set(x => { x.walkinShare = v; })} />
          <Field k="paceWindowDays" value={a.paceWindowDays} onChange={v => set(x => { x.paceWindowDays = v; })} />
          <Field k="momentumWindowDays" value={a.momentumWindowDays} onChange={v => set(x => { x.momentumWindowDays = v; })} />
          <Field k="staleUnconfirmedDays" value={a.staleUnconfirmedDays} onChange={v => set(x => { x.staleUnconfirmedDays = v; })} />
          <Field k="signalMinPeople" value={a.signalMinPeople} onChange={v => set(x => { x.signalMinPeople = v; })} />
          <Field k="signalNoiseFloorPP" value={a.signalNoiseFloorPP} step={0.5} onChange={v => set(x => { x.signalNoiseFloorPP = v; })} />
          <Field k="venueCapacityPerDay" value={a.venueCapacityPerDay ?? NaN} step={50} onChange={v => set(x => { x.venueCapacityPerDay = Number.isFinite(v) ? v : null; })} />
        </div>
        <div style={{ marginTop: 10 }}>
          <span className="label">{meta('defaultIntentSignals')?.label} <Mark kind="assumption" /></span>
          <div className="row">{eventTypes.map(t => (
            <label key={t} className="row" style={{ gap: 4 }}>
              <input type="checkbox" checked={a.defaultIntentSignals.includes(t)} onChange={e => set(x => { x.defaultIntentSignals = e.target.checked ? [...x.defaultIntentSignals, t] : x.defaultIntentSignals.filter(y => y !== t); })} />{t}
            </label>))}</div>
          <span className="sub">{meta('defaultIntentSignals')?.why}</span>
        </div>
      </div>

      <div className="panel">
        <header><h3>Decision rules</h3><span className="hint">Used for SCALE / KEEP / FIX / STOP and for flags</span></header>
        <div className="form-grid settings-grid">
          {T('scaleCostRatio')}{T('fixCostRatio')}{T('stopCostRatio')}{T('inefficientCostRatio')}
          {T('minShowRate', true)}{T('goodShowRate', true)}{T('minRegRate', true)}{T('momentumDrop', true)}{T('budgetOverPacePP', true)}
          {T('minIdentifiedForFlag', false, 1)}{T('minPrevRegsForMomentumFlag', false, 1)}
        </div>
      </div>

      <div className="panel">
        <header><h3>Simulator saturation and persona mapping</h3><span className="hint">Secondary assumptions: open to edit</span></header>
        <Details id="settings-elasticity" summary="Budget simulator saturation (elasticity per channel)">
      <div className="panel" data-testid="settings-elasticity">
        <header><h3>Budget simulator saturation (e)</h3><span className="hint">outcome ∝ spend^(1/(1+e)) — higher e saturates faster</span></header>
        <div className="form-grid settings-grid">
          <Field k="elasticity.default" value={a.elasticity.default} step={0.05} onChange={v => set(x => { x.elasticity.default = v; })} />
          <label>Source label for per-channel values<input value={a.elasticity.byChannelSource} onChange={e => set(x => { x.elasticity.byChannelSource = e.target.value; })} /></label>
        </div>
        <table className="grid" style={{ marginTop: 8 }}>
          <thead><tr><th>Channel</th><th className="r">e</th><th>Source</th></tr></thead>
          <tbody>{channels.map(ch => {
            const v = a.elasticity.byChannel[ch];
            return (
              <tr key={ch}>
                <td>{ch}{!present.has(ch) && <span className="sub">not in this dataset</span>}</td>
                <td className="r"><input className="num" type="number" step={0.05} min={0} style={{ width: 90 }} placeholder={String(a.elasticity.default)} value={v ?? ''}
                  onChange={e => set(x => { if (e.target.value === '') delete x.elasticity.byChannel[ch]; else x.elasticity.byChannel[ch] = Number(e.target.value); })} data-testid={`elasticity-${ch}`} /></td>
                <td>{v == null ? <span className="hint">default assumption (leave empty)</span> : <>{a.elasticity.byChannelSource} <Mark kind="assumption" /></>}</td>
              </tr>);
          })}</tbody>
        </table>
      </div>

        </Details>
        <Details id="settings-personas" summary="Persona mapping (channel → persona)">
      <div className="panel" data-testid="settings-personas">
        <header><h3>Personas</h3><span className="hint">{meta('personas')?.why}</span><span className="spacer" />
          <button className="btn small" onClick={() => set(x => { x.personas.splice(x.personas.findIndex(p => p.walkIns) >= 0 ? x.personas.findIndex(p => p.walkIns) : x.personas.length, 0, { name: `Persona ${x.personas.length + 1}`, channels: [] }); })}>Add persona</button></header>
        <table className="grid">
          <thead><tr><th>Persona</th><th>Channels</th><th></th></tr></thead>
          <tbody>{a.personas.map((p, i) => (
            <tr key={i}>
              <td style={{ width: 200 }}><input className="cell" value={p.name} onChange={e => set(x => { x.personas[i].name = e.target.value; })} /></td>
              <td>{p.walkIns ? <span className="hint">walk-ins and other visitors with no campaign (fixed)</span> : (
                <div className="row">{channels.map(ch => (
                  <label key={ch} className="row" style={{ gap: 4 }}>
                    <input type="checkbox" checked={p.channels.includes(ch)} onChange={e => set(x => { x.personas[i].channels = e.target.checked ? [...x.personas[i].channels, ch] : x.personas[i].channels.filter(c => c !== ch); })} data-testid={`persona-${i}-${ch}`} />
                    {ch}{!present.has(ch) && <span className="hint">(absent)</span>}
                  </label>))}</div>)}</td>
              <td className="r">{!p.walkIns && <button className="btn small danger" onClick={() => set(x => { x.personas.splice(i, 1); })}>Remove</button>}</td>
            </tr>))}</tbody>
        </table>
        <p className="hint">Channels in no persona show as “Unmapped” on Channels — never dropped. A channel ticked in two personas counts in the first one.</p>
      </div>
        </Details>
      </div>
      <div className="panel settings-bar" data-testid="settings-bar">
        {errors.length > 0 && <div className="msg err">{errors.filter(e => !fieldFor(e)).map(e => <div key={e}>{e}</div>)}{errors.some(e => fieldFor(e)) && <div>Fix the fields marked in red.</div>}</div>}
        {msg && <div className={`msg ${msg.kind}`} data-testid="settings-msg">{msg.text}</div>}
        <div className="form-actions" style={{ marginTop: 0 }}>
          {dirty && <span className="hint" style={{ marginRight: 'auto' }}>Unsaved changes</span>}
          <button className="btn danger" onClick={reset} data-testid="settings-reset">Reset to defaults</button>
          <button className="btn" disabled={!dirty} onClick={() => { setA(clone(withDefaults(saved))); setMsg(null); }}>Discard</button>
          <button className="btn primary" disabled={!dirty} onClick={save} data-testid="settings-save">Save changes</button>
        </div>
      </div>
    </ErrorsCtx.Provider>
  );
}
