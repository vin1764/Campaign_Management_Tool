// Settings → Advanced → "2026 plan (Part 1)": the plan file, editable in the app. Saved into the workspace (shared,
// logged); "Reset to the plan file" goes back to src/config/plan-2026.json. Plan edits move only targets, pace,
// guardrails and bet flags — never a recommendation.
import { useState } from 'react';
import { pendingFields, PLAN_DEFAULT, validatePlan, type PlanConfig } from '../engine/plan';
import type { Actions, AppState } from '../state/useApp';
import { Drawer } from '../ui/layout';

export function PlanEditor({ st, actions }: { st: AppState; actions: Actions }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [errs, setErrs] = useState<string[]>([]);
  const edited = !!st.ws.plan;
  const begin = () => { setText(JSON.stringify(st.plan, null, 2)); setErrs([]); setOpen(true); };
  const check = (t: string): PlanConfig | null => {
    let p: unknown;
    try { p = JSON.parse(t); } catch (e) { setErrs([`Not valid JSON: ${(e as Error).message}`]); return null; }
    const v = validatePlan(p); setErrs(v); return v.length ? null : (p as PlanConfig);
  };
  const save = () => {
    const p = check(text); if (!p) return;
    actions.mutateWs(w => ({ ...w, plan: p, activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: `2026 plan edited by ${st.me}` }] }));
    setOpen(false);
  };
  const reset = () => {
    if (!confirm('Go back to the plan file (src/config/plan-2026.json)? Edits made in the app are dropped.')) return;
    actions.mutateWs(w => { const { plan: _drop, ...rest } = w; void _drop; return { ...rest, activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: '2026 plan reset to the plan file' }] }; });
    setOpen(false);
  };
  const pending = pendingFields(st.plan).length;
  return (
    <>
      <div className="set-row" data-testid="row-plan">
        <div className="set-text"><div className="set-label">Plan (Part 1)</div>
          <div className="set-hint">{edited ? 'Edited in the app' : 'From the plan file'}{pending ? ` · ${pending} values pending` : ''}</div></div>
        <div className="set-right"><div className="set-controls"><button className="btn" onClick={begin} data-testid="plan-edit">Edit plan</button></div></div>
      </div>
      {open && (
        <Drawer testid="plan-editor" title="Edit the 2026 plan (Part 1)" onClose={() => setOpen(false)}
          footer={<>{edited && <button className="btn link-quiet" onClick={reset} data-testid="plan-reset">Reset to the plan file</button>}<span className="spacer" />
            <button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" onClick={save} data-testid="plan-save">Save plan</button></>}>
          <p className="hint" style={{ margin: 0 }}>Targets, tiers, guardrails, channel spend, persona calls, the five bets and their scale / change / stop rules. Rules look like {'{"op": ">=", "value": 3, "action": "…"}'}; shares are written as 0.75.</p>
          {errs.length > 0 && <div className="msg err" data-testid="plan-errors">{errs.map(e => <div key={e}>{e}</div>)}</div>}
          <textarea className="plan-json" value={text} spellCheck={false} onChange={e => { setText(e.target.value); if (errs.length) check(e.target.value); }} data-testid="plan-json" />
          {text === JSON.stringify(PLAN_DEFAULT, null, 2) && <p className="hint">This is the plan file as shipped.</p>}
        </Drawer>)}
    </>
  );
}
