// Channels — the campaign owner's job: "how is my channel doing, and what should change?"
import { Fragment, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { costAxis, rateAxis, shareAxis } from '../ui/chartAxes';
import { diagnose, simulateReallocation, type Recommendation, type SimResult } from '../engine/insights';
import type { CampaignMetrics } from '../engine/metrics';
import { COST_LABELS, defaultCampaignOrder, outcomeShares, personaOfChannel, personaRollup } from '../engine/overview';
import type { Actions, AppState } from '../state/useApp';
import { ApplyDecisionSheet } from './ApplyDecision';
import { planView } from '../engine/decisions';
import { personaPlanRows } from '../engine/personaPlan';
import { PlanBadge } from './PlanCards';
import { fmt } from '../ui/format';
import { Mark, Num } from '../ui/Num';
import { Card, Info, Verdict } from '../ui/Layout';
import { channelsVerdict, costRatios } from '../ui/verdicts';
import { AskButton } from '../ui/AskButton';
import { decisionLabel, TIP } from '../ui/glossary';

const ROWS = 7;
type Col = { key: string; label: string; get: (c: CampaignMetrics, r?: Recommendation) => number | string | null; title?: string };

/** cost cell: null explained instead of shown as 0 */
function CostCell({ v, spend, pre, n }: { v: number | null; spend: number; pre?: boolean; n: number }) {
  if (v != null) return <Num v={v} f="inr" />;
  const why = spend <= 0 ? 'n/a — no spend' : pre ? 'n/a — before event' : n === 0 ? 'n/a — no outcomes' : 'n/a';
  return <span className="hint" title={why}>{why}<Mark kind="data" note={why} /></span>;
}

export function Channels({ st, actions }: { st: AppState; actions: Actions }) {
  const { s } = st;
  const d = useMemo(() => diagnose(s), [s]);
  const rec = useMemo(() => new Map(d.recommendations.map(r => [r.campaign_id, r])), [d]);
  const [view, setView] = useState<'campaigns' | 'personas'>('campaigns');
  // default: decision severity (STOP, FIX, KEEP, SCALE), then cost per outcome — never an all-zero column
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'default', dir: 1 });
  const [open, setOpen] = useState<string | null>(null);
  const [allRows, setAllRows] = useState(false);
  const [applying, setApplying] = useState<Recommendation | null>(null);
  const [applied, setApplied] = useState<string | null>(null);
  const [tableView, setTableView] = useState<'decisions' | 'plan'>('decisions');
  const openTasks = useMemo(() => st.ws.tasks.filter(t => t.status !== 'done' && t.campaign_id).reduce((m, t) => m.set(t.campaign_id!, (m.get(t.campaign_id!) ?? 0) + 1), new Map<string, number>()), [st.ws.tasks]);
  const post = s.phase !== 'pre-event';
  const personas = s.assumptions.personas;
  const costOf = (c: CampaignMetrics) => (post ? c.cpv : c.cpr);
  const outName = post ? 'Visitors' : 'Registrations';

  const cols: Col[] = [
    { key: 'name', label: 'Campaign', get: c => c.campaign_name },
    { key: 'spend', label: 'Spend', get: c => c.spend },
    { key: 'outcome', label: outName, get: c => (post ? c.visitors : c.registered), title: post ? 'visitors this campaign brought' : 'registrations this campaign brought' },
    { key: 'cost', label: post ? 'Cost / visitor' : 'Cost / registration', get: c => costOf(c) },
    { key: 'show', label: 'Show-up of confirmed', get: c => c.showRate, title: TIP.turnUp },
    { key: 'attend', label: 'Attend of identified', get: c => c.attendRate, title: TIP.attend },
    { key: 'decision', label: 'Decision', get: (_c, r) => ['STOP', 'FIX', 'KEEP', 'SCALE'].indexOf(r?.decision ?? 'KEEP') },
  ];
  const rows = useMemo(() => {
    if (sort.key === 'default') return defaultCampaignOrder(s, new Map([...rec].map(([k, v]) => [k, v.decision])));
    const col = cols.find(c => c.key === sort.key)!;
    return [...s.campaigns].sort((a, b) => {
      const x = col.get(a, rec.get(a.campaign_id)), y = col.get(b, rec.get(b.campaign_id));
      if (x == null) return 1; if (y == null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [s, sort, rec]); // eslint-disable-line
  const head = (c: Col, cls = 'r') => (
    <th key={c.key} className={`sortable ${cls}`} title={c.title} onClick={() => setSort(o => ({ key: c.key, dir: o.key === c.key ? (o.dir === 1 ? -1 : 1) : -1 }))}>
      {c.label}{(c.key === 'show' || c.key === 'attend') && c.title ? <Info text={c.title} /> : null}{sort.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
    </th>);

  return (
    <>
      <div className="page-head">
        <h2>Channels</h2>
        <div className="seg" role="tablist">
          <button className={view === 'campaigns' ? 'on' : ''} onClick={() => setView('campaigns')} data-testid="view-campaigns">Campaigns</button>
          <button className={view === 'personas' ? 'on' : ''} onClick={() => setView('personas')} data-testid="view-personas">Personas</button>
        </div>
      </div>
      <Verdict text={channelsVerdict(s, d.recommendations)} />

      <div className="grid12">
        <CostScatter className="span6" st={st} rec={rec} />
        <Simulator className="span6" key={st.active.key} st={st} />
      </div>

      {view === 'campaigns' && (
        <div className="panel card" data-testid="channels-table">
          <header className="card-header"><div className="ch-text"><h3>Campaigns and decisions<Info testid="default-sort" text={`${sort.key === 'default' ? 'Sorted by decision severity, then cost per outcome. ' : ''}Click a row for the reasons and the full funnel. Decisions compare each campaign's ${d.recommendations[0]?.metricUsed ?? 'cost per outcome'} with the ${COST_LABELS.benchmark} (${fmt(post ? s.blended.cpv : s.blended.cpr, 'inr')}); thresholds are editable in Settings. ${COST_LABELS.explain} Email and engagement rates use each interaction's own campaign: ${s.engagementAttribution}`} /></h3></div>
            <div className="ch-actions"><div className="seg" role="group" aria-label="Table view"><button className={tableView === 'decisions' ? 'on' : ''} onClick={() => setTableView('decisions')} data-testid="table-decisions">Decisions</button><button className={tableView === 'plan' ? 'on' : ''} onClick={() => setTableView('plan')} data-testid="table-plan">Plan</button></div>
              {sort.key !== 'default' && <button className="btn" onClick={() => setSort({ key: 'default', dir: 1 })}>Default order</button>}<AskButton about={{ section: 'channels-table', entities: [], asOf: s.asOf }} /></div></header>
          {applied && <div className="msg ok" data-testid="apply-done" onClick={() => setApplied(null)}>{applied}</div>}
          {tableView === 'plan' ? <PlanTable st={st} /> : <>
          <table className="grid">
            <thead><tr>{head(cols[0], '')}{cols.slice(1).map(c => head(c))}</tr></thead>
            <tbody>
              {(allRows ? rows : rows.slice(0, ROWS)).map(c => {
                const r = rec.get(c.campaign_id)!;
                const persona = personaOfChannel(String(c.channel), personas) ?? 'Unmapped';
                const outShare = post ? c.visitorShare : c.regShare;
                return (
                  <Fragment key={c.campaign_id}>
                    <tr onClick={() => setOpen(o => (o === c.campaign_id ? null : c.campaign_id))} style={{ cursor: 'pointer' }} data-testid={`row-${c.campaign_id}`}>
                      <td><b>{c.campaign_name}</b>{openTasks.get(c.campaign_id) ? <a className="task-count" href="#/manage/tasks" data-testid="open-tasks" title={`${openTasks.get(c.campaign_id)} open task${openTasks.get(c.campaign_id) === 1 ? '' : 's'} for this campaign — open Manage → Tasks`} onClick={e => e.stopPropagation()}>{openTasks.get(c.campaign_id)}</a> : null}<span className="sub">{c.owner_name}</span></td>
                      <td className="r"><Num v={c.spend} f="inr" /></td>
                      <td className="r"><Num v={post ? c.visitors : c.registered} /></td>
                      <td className="r"><CostCell v={costOf(c)} spend={c.spend} pre={!post} n={post ? c.visitors : c.registered} /></td>
                      <td className="r">{c.showRate == null ? <span className="hint">{post ? 'n/a' : 'n/a — before event'}</span> : <Num v={c.showRate} f="pct" />}</td>
                      <td className="r">{c.attendRate == null ? <span className="hint">{post ? 'n/a' : 'n/a — before event'}</span> : <Num v={c.attendRate} f="pct" />}</td>
                      <td className="r"><button className={`decision ${r.decision} apply-pill`} data-testid="decision" title={`${r.decision} — click to apply it to the plan`} onClick={e => { e.stopPropagation(); setApplied(null); setApplying(r); }}>{decisionLabel(r.decision)}</button> <span className="hint">{open === c.campaign_id ? '▴' : '▾'}</span>
                        <AskButton testid="row-ask" about={{ section: 'channels-table', entities: [{ kind: 'campaign', id: c.campaign_id, label: c.campaign_name }], asOf: s.asOf }} /></td>
                    </tr>
                    {open === c.campaign_id && (
                      <tr className="expand"><td colSpan={7}>
                        <b>Why “{decisionLabel(r.decision)}”:</b> {r.reasons.join(' ')}
                        {' '}<span className="hint">({r.metricUsed}: {r.value == null ? 'n/a' : fmt(r.value, 'inr')} vs the average {r.benchmark == null ? 'n/a' : fmt(r.benchmark, 'inr')} across paid campaigns; thresholds are editable in Settings)</span>
                        <dl className="facts">
                          <div><dt>Channel · persona</dt><dd title="Persona mapping is an editable assumption (Settings)">{c.channel} · {persona}</dd></div>
                          <div><dt>Funnel</dt><dd>gave details <Num v={c.identified} /> → registered <Num v={c.registered} /> → confirmed <Num v={c.funnel.confirmed} /> → came <Num v={c.funnel.reachedGate} /> → let in <Num v={c.funnel.admitted} /></dd></div>
                          <div><dt>Other visitors</dt><dd>came without confirming <Num v={c.side.attendedWithoutConfirming} />, without registering <Num v={c.side.attendedWithoutRegistering} /></dd></div>
                          <div><dt>Costs</dt><dd>per registration <CostCell v={c.cpr} spend={c.spend} n={c.registered} /> · per visitor <CostCell v={c.cpv} spend={c.spend} pre={!post} n={c.visitors} /></dd></div>
                          <div><dt>Spend share vs {post ? 'visitor' : 'registration'} share</dt><dd><Num v={c.spendShare} f="pct" /> vs <Num v={outShare} f="pct" /></dd></div>
                          <div><dt>Momentum</dt><dd>{post ? 'n/a — event started' : c.momentum == null ? 'n/a' : <Num v={c.momentum} f="pct" />}</dd></div>
                        </dl>
                      </td></tr>)}
                  </Fragment>);
              })}
            </tbody>
          </table>
          </>}
          {applying && <ApplyDecisionSheet st={st} actions={actions} rec={applying} flags={d.flags} onClose={() => setApplying(null)} onDone={m => { setApplying(null); setApplied(m); }} />}
          {tableView === 'decisions' && rows.length > ROWS && <footer className="card-footer"><button className="btn" data-testid="campaigns-all" onClick={() => setAllRows(v => !v)}>{allRows ? 'Show fewer' : `Show all ${rows.length}`}</button></footer>}
        </div>
      )}

      {view === 'personas' && <PersonaTable st={st} />}

      <div className="grid12">
        <ShareChart className="span12" st={st} by={view === 'personas' ? 'persona' : 'campaign'} />
      </div>
    </>
  );
}

const DECISION_COLOR: Record<string, string> = { STOP: '#b3261e', FIX: '#c98a00', KEEP: '#8a96a5', SCALE: '#1d7a46' };

/** Lead chart: cost per outcome (x) vs show-up / registration rate (y); bubble = spend; colour = decision. Fitted axes,
 *  two light zones split by the average-cost line and the Fix rule from Settings, every bubble labelled. */
function CostScatter({ st, rec, className = '' }: { st: AppState; rec: Map<string, Recommendation>; className?: string }) {
  const { s } = st;
  const post = s.phase !== 'pre-event';
  const bench = post ? s.blended.cpv : s.blended.cpr;
  const T0 = s.assumptions.thresholds;
  const fixBelow = post ? T0.minShowRate : T0.minRegRate;
  // zones follow the decision rules: below the Fix floor every campaign is Fix or Stop; Invest more needs cost ≤ the
  // Invest-more ratio × the average and (after the fest) the show-up needed to invest more
  const investRate = post ? T0.goodShowRate : T0.minRegRate, investCost = bench != null ? bench * T0.scaleCostRatio : null;
  const pts = s.campaigns.map(c => ({ id: c.campaign_id, name: c.campaign_name, x: post ? c.cpv : c.cpr, y: post ? c.showRate : c.regRate, z: Math.max(0, c.spend), decision: rec.get(c.campaign_id)?.decision ?? 'KEEP' }));
  const plotted = pts.filter(p => p.x != null && p.y != null && Number.isFinite(p.x) && Number.isFinite(p.y)) as { id: string; name: string; x: number; y: number; z: number; decision: string }[];
  const left = pts.filter(p => !plotted.includes(p as never));
  const yName = post ? 'Show-up' : 'Registration rate';
  const xName = post ? 'Cost per visitor' : 'Cost per registration';
  const title = scatterTitle(plotted, bench, post);
  const xa = costAxis([...plotted.map(p => p.x), ...(bench != null ? [bench] : [])]);
  const ya = rateAxis([...plotted.map(p => p.y), fixBelow]);
  const [hover, setHover] = useState<string | null>(null);
  // every bubble is labelled. Positions are laid out ONCE for all bubbles (deterministic, independent of render order):
  // the data are mapped to pixels with the fitted axes and the chart size; each label (left to right) takes the
  // best free spot around its bubble, avoiding bubbles, labels already placed, the average line and the plot edges.
  const M = { top: 18, left: 4 }, YW = 52;
  const zMax = Math.max(1, ...plotted.map(p => p.z)), zMin = 0;
  const radius = (z: number) => Math.sqrt((50 + ((z - zMin) / Math.max(1, zMax - zMin)) * 650) / Math.PI);
  const layoutCache: { key: string; at: Map<string, { dx: number; dy: number; far: boolean; w: number }> } = { key: '', at: new Map() };
  const layout = (W: number, H: number) => {
    const key = `${W}x${H}`; if (layoutCache.key === key) return layoutCache.at;
    // W × H = the plot area (what recharts passes as parentViewBox); it starts after the left margin + y axis
    const L = M.left + YW, R = L + W, T = M.top, B = T + H;
    const X = (v: number) => L + ((v - xa.domain[0]) / (xa.domain[1] - xa.domain[0])) * (R - L);
    const Y = (v: number) => B - ((v - ya.domain[0]) / (ya.domain[1] - ya.domain[0])) * (B - T);
    const boxes: { x: number; y: number; w: number; h: number }[] = plotted.map(p => { const r = radius(p.z); return { x: X(p.x), y: Y(p.y), w: 2 * r + 2, h: 2 * r + 2 }; });
    const line = bench != null ? X(bench) : null;
    const leaders: [number, number, number, number][] = [];
    const cross = (a: [number, number, number, number], b: [number, number, number, number]) => {
      const o = (p: number[], q: number[], r: number[]) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
      const [p1, p2, p3, p4] = [[a[0], a[1]], [a[2], a[3]], [b[0], b[1]], [b[2], b[3]]];
      return o(p1, p2, p3) !== o(p1, p2, p4) && o(p3, p4, p1) !== o(p3, p4, p2);
    };
    const at = new Map<string, { dx: number; dy: number; far: boolean; w: number }>();
    // left to right: bubbles near the axis have the fewest free spots, so they choose first
    // left to right in 40 px columns, top first within a column: labels keep the bubbles' vertical order (no X)
    for (const p of [...plotted].sort((a, b) => Math.floor(X(a.x) / 40) - Math.floor(X(b.x) / 40) || Y(a.y) - Y(b.y) || b.z - a.z)) {
      const cx = X(p.x), cy = Y(p.y), r = radius(p.z), w = p.name.length * 6.2 + 4, h = 13;
      const nearLine: [number, number][] = line != null && Math.abs(line - cx) < w ? ([4, -12, 20, -26, 34, 48] as const).map(d => [line + Math.sign(line - cx || 1) * (w / 2 + 6) - cx, d] as [number, number]) : [];
      const tries: [number, number][] = [[0, -r - 6], [0, r + 13], [r + 4 + w / 2, 4], [-r - 4 - w / 2, 4], ...nearLine, [0, -r - 20], [0, r + 27], [r + 4 + w / 2, -12], [-r - 4 - w / 2, 18],
        [r + 8 + w / 2, -26], [-r - 8 - w / 2, 30], [0, -r - 34], [0, r + 41], [r + 10 + w / 2, 24], [-r - 10 - w / 2, -20], [r + 12 + w / 2, -40], [r + 12 + w / 2, 38],
        [r + 40 + w / 2, 4], [r + 40 + w / 2, -18], [r + 40 + w / 2, 26], [-r - 40 - w / 2, 4]];
      const outside = (bx: number, by: number) => by - h < T - 14 || by > B - 2 || bx - w / 2 < L + 1 || bx + w / 2 > R;
      const side = line == null ? 0 : Math.sign(cx - line);
      const overlaps = (bx: number, by: number) => boxes.filter(q => Math.abs(q.x - bx) < (q.w + w) / 2 && Math.abs(q.y - (by - 4)) < (q.h + h) / 2).length
        + (line != null && Math.abs(line - bx) < w / 2 + 3 ? 1.5 : line != null && Math.sign(bx - line) !== side ? 0.3 : 0);
      // a leader line (spots 4+) must not run through a label already placed
      const own = boxes[plotted.indexOf(p)];
      const crosses = (tx: number, ty: number) => { let n = 0; for (let t = 0.2; t <= 0.9; t += 0.1) { const sx = cx + tx * t, sy = cy + ty * t; if (boxes.some(q => q !== own && Math.abs(q.x - sx) < q.w / 2 && Math.abs(q.y - sy) < q.h / 2)) n++; } return n > 0 ? 1 : 0; };
      const edges = [Y(fixBelow), Y(investRate)];
      const alongEdge = (ty: number) => (edges.some(e => Math.abs(cy - e) < 7 && Math.abs(cy + ty - 4 - e) < 7) ? 1 : 0);
      let k = 0, best = Infinity;
      const crossesLeader = (tx: number, ty: number) => (leaders.some(l => cross(l, [cx, cy, cx + tx, cy + ty])) ? 1 : 0);
      tries.forEach(([tx, ty], i) => { const sc = (outside(cx + tx, cy + ty) ? 1000 : 0) + overlaps(cx + tx, cy + ty) * 10 + (i >= 4 ? crosses(tx, ty) * 6 + alongEdge(ty) * 4 + crossesLeader(tx, ty) * 8 : 0) + i * 0.1; if (sc < best) { best = sc; k = i; } });
      const [dx, dy] = tries[k];
      boxes.push({ x: cx + dx, y: cy + dy - 4, w, h });
      // a leader line becomes an obstacle too, so later labels do not sit on it
      if (k >= 4) { for (let t = 0.3; t <= 0.8; t += 0.25) boxes.push({ x: cx + dx * t, y: cy + dy * t, w: 2, h: 2 }); leaders.push([cx, cy, cx + dx, cy + dy]); }
      at.set(p.name, { dx, dy, far: k >= 4, w });
    }
    layoutCache.key = key; layoutCache.at = at;
    return at;
  };
  const label = (props: { x?: number | string; y?: number | string; width?: number | string; value?: unknown; parentViewBox?: { width?: number; height?: number } }) => {
    const r = Number(props.width ?? 0) / 2, cx = Number(props.x) + r, cy = Number(props.y) + r;
    const text = String(props.value ?? '');
    const spot = layout(props.parentViewBox?.width ?? 800, props.parentViewBox?.height ?? 240).get(text) ?? { dx: 0, dy: -r - 6, far: false, w: 0 };
    // the leader ends at the label's edge nearest the bubble (left/right edge for side labels, top/bottom otherwise)
    const side = Math.abs(spot.dx) > spot.w / 2;
    const ex = side ? cx + spot.dx - Math.sign(spot.dx) * (spot.w / 2 + 1) : cx + spot.dx;
    const ey = side ? cy + spot.dy - 4 : cy + spot.dy + (spot.dy < 0 ? 3 : -11);
    const len = Math.hypot(ex - cx, ey - cy) || 1;
    return <g>{spot.far && <line x1={cx + ((ex - cx) / len) * r} y1={cy + ((ey - cy) / len) * r} x2={ex} y2={ey} stroke="#8a96a5" strokeWidth={1} />}
      <text x={cx + spot.dx} y={cy + spot.dy} textAnchor="middle" fontSize={11} fill={text === hover ? '#1c2430' : '#3b4656'} fontWeight={text === hover ? 600 : 400}
        stroke="#ffffff" strokeWidth={4} strokeLinejoin="round" paintOrder="stroke">{text}</text></g>;
  };
  const present = (['SCALE', 'KEEP', 'FIX', 'STOP'] as const).filter(k => plotted.some(p => p.decision === k));
  const info = `Each bubble is a campaign: ${xName.toLowerCase()} (across) vs ${yName.toLowerCase()} (up); bubble size = spend; colour = decision. `
    + `Dashed line = the average ${xName.toLowerCase()} across paid campaigns. Red zone: ${yName.toLowerCase()} below the Fix rule (${fmt(fixBelow, 'pct')}) — every campaign there is Fix or Stop. Green zone: cost at most ${T0.scaleCostRatio}× the average and ${yName.toLowerCase()} at least ${fmt(investRate, 'pct')} — the Invest more rule (other checks can still make it Fix). Rules are in Settings.`
    + (left.length ? ` Not plotted (no cost or no rate at this date): ${left.map(p => p.name).join(', ')}.` : '');
  return (
    <Card className={className} testid="cost-scatter" title={title} info={info} ask={{ section: 'channels-chart', entities: [], asOf: s.asOf }}
      footer={<span className="legend-chips" data-testid="scatter-legend">{present.map(k => <span key={k} className="lchip"><i style={{ background: DECISION_COLOR[k] }} />{decisionLabel(k)}</span>)}
        {left.length > 0 && <span className="lchip not-plotted" data-testid="not-plotted" title={`Not plotted (no cost or no rate at this date): ${left.map(p => p.name).join(', ')}`}>{left.length} not plotted</span>}</span>}>
      {plotted.length ? <div className="chart" style={{ height: 240 }}><ResponsiveContainer>
        <ScatterChart margin={{ top: 18, right: 16, bottom: 16, left: 4 }}>
          <CartesianGrid stroke="#eef0f3" />
          {investCost != null && <ReferenceArea x1={xa.domain[0]} x2={investCost} y1={investRate} y2={ya.domain[1]} fill="#1d7a46" fillOpacity={0.07} stroke="none" ifOverflow="hidden"
            label={{ value: 'Invest more', position: 'insideTopLeft', fontSize: 11, fill: '#1d7a46' }} />}
          <ReferenceArea x1={xa.domain[0]} x2={xa.domain[1]} y1={ya.domain[0]} y2={fixBelow} fill="#b3261e" fillOpacity={0.05} stroke="none" ifOverflow="hidden"
            label={{ value: 'Fix or stop', position: 'insideBottomRight', fontSize: 11, fill: '#b3261e' }} />
          <XAxis type="number" dataKey="x" name={xName} domain={xa.domain} ticks={xa.ticks} tickFormatter={(v: number) => fmt(v, 'inr')} fontSize={11}
            label={{ value: xName, position: 'insideBottom', offset: -8, fontSize: 11 }} />
          <YAxis type="number" dataKey="y" name={yName} domain={ya.domain} ticks={ya.ticks} tickFormatter={(v: number) => fmt(v, 'pct')} fontSize={11} width={52}
            label={{ value: yName, angle: -90, position: 'insideLeft', fontSize: 11, dy: 40 }} />
          <ZAxis type="number" dataKey="z" range={[50, 700]} name="Spend" />
          {bench != null && <ReferenceLine x={bench} stroke="#5d6b7c" strokeDasharray="5 4" label={{ value: `Average ${fmt(bench, 'inr')}`, position: 'top', fontSize: 11, fill: '#3b4656' }} />}
          <Tooltip cursor={false} content={({ active, payload }) => {
            const p = active && payload?.[0]?.payload as (typeof plotted)[number] | undefined;
            if (!p) return null;
            return <div className="tip" data-testid="scatter-tip"><b>{p.name}</b><div>{xName} {fmt(p.x, 'inr')}{bench ? ` (${(p.x / bench).toFixed(1)}× the average)` : ''}</div>
              <div>{yName} {fmt(p.y, 'pct1')} · spend {fmt(p.z, 'inr')}</div><div>Decision <span className={`decision ${p.decision}`}>{decisionLabel(p.decision)}</span></div></div>;
          }} />
          <Scatter data={[...plotted].sort((a, b) => b.z - a.z)} isAnimationActive={false} onMouseEnter={(d: unknown) => setHover((d as { name?: string })?.name ?? null)} onMouseLeave={() => setHover(null)}>
            {[...plotted].sort((a, b) => b.z - a.z).map(p => <Cell key={p.id} fill={DECISION_COLOR[p.decision]} fillOpacity={0.8} stroke="#fff" strokeWidth={1.5} />)}
            <LabelList dataKey="name" content={label as never} />
          </Scatter>
        </ScatterChart></ResponsiveContainer></div>
        : <p className="empty">Nothing to plot yet: no campaign has both a cost and a rate at this date.</p>}
    </Card>
  );
}

/** "<most expensive> costs N× the average" — computed, ≤ 8 words. */
function scatterTitle(pts: { name: string; x: number; y: number }[], bench: number | null, post: boolean): string {
  if (pts.length < 2 || bench == null || !(bench > 0)) return post ? 'Cost per visitor vs show-up' : 'Cost per registration vs registration rate';
  const hi = [...pts].sort((a, b) => b.x - a.x)[0];
  return `${hi.name} costs ${(hi.x / bench).toFixed(1)}× the average`;
}

function PersonaTable({ st }: { st: AppState }) {
  const { s, plan } = st;
  const rows = useMemo(() => personaPlanRows(s, plan), [s, plan]);
  const post = s.phase !== 'pre-event';
  const { configuredButAbsent } = useMemo(() => personaRollup(s), [s]);
  const na = (kind: string) => <span className="hint">{kind === 'walk-ins' ? '—' : post ? 'n/a' : 'n/a — before event'}</span>;
  return (
    <div className="panel card" data-testid="persona-table">
      <header className="card-header"><div className="ch-text"><h3>Personas: data and the 2026 plan<Info text={`Visitors, attend, show-up, cost and spend are measured in the active data. Plan spend, base visitors and the call are team inputs from the Part 1 plan (src/config/plan-2026.json). Campaigns map to personas by channel id (${s.assumptions.personaSource}; editable in Settings).${configuredButAbsent.length ? ` Mapped but not in this dataset: ${configuredButAbsent.join(', ')}.` : ''} ${TIP.turnUp} ${TIP.attend}`} /></h3></div></header>
      <table className="grid">
        <thead><tr><th>Persona</th><th className="r">Visitors</th><th className="r">Attend of identified<Info text={TIP.attend} /></th><th className="r">Show-up of confirmed<Info text={TIP.turnUp} /></th><th className="r">₹ / visitor</th><th className="r">Spend → plan</th><th className="r">Base visitors</th><th>Call <PlanBadge /></th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.persona} data-testid={`persona-${r.persona}`}>
              <td><b>{r.persona}</b><span className="sub">{r.kind === 'walk-ins' ? 'walk-ins and other visitors with no campaign' : r.kind === 'unmapped' ? `not in any persona: ${r.channels.join(', ')}` : r.campaigns.join(', ') || 'none in this dataset'}</span></td>
              <td className="r"><Num v={r.visitors} /></td>
              <td className="r">{r.attendRate == null ? na(r.kind) : <Num v={r.attendRate} f="pct" />}</td>
              <td className="r">{r.showRate == null ? na(r.kind) : <Num v={r.showRate} f="pct" />}</td>
              <td className="r">{r.cpv == null ? <span className="hint">{r.spend <= 0 ? 'no spend' : 'n/a'}</span> : <Num v={r.cpv} f="inr" />}</td>
              <td className="r">{r.kind !== 'persona' ? <span className="hint">—</span> : <><Num v={r.spend} f="inr" /> → {r.planSpend == null ? <span className="hint" title="Plan spend per channel is pending (Part 1 hand-off)">pending</span> : <Num v={r.planSpend} f="inr" kind="assumption" note="plan value" />}</>}</td>
              <td className="r">{r.kind !== 'persona' ? <span className="hint">—</span> : r.baseVisitors == null ? <span className="hint" title="Pending: Part 1 hand-off">pending</span> : <Num v={r.baseVisitors} kind="assumption" note="plan value" />}</td>
              <td>{r.call ?? <span className="hint">—</span>}{r.conflict && <span className="conflict" data-testid="persona-conflict" title={r.conflict}> <span className="dot medium" /> data disagrees</span>}</td>
            </tr>))}
        </tbody>
      </table>
    </div>
  );
}

function ShareChart({ st, by, className = '' }: { st: AppState; by: 'campaign' | 'persona'; className?: string }) {
  const { outcome: outcomeRaw, rows } = useMemo(() => outcomeShares(st.s, by), [st.s, by]);
  const outcome = outcomeRaw === 'verified visitors' ? 'visitors' : outcomeRaw;
  const data = rows.map(r => ({ name: r.name, identified: (r.identifiedShare ?? 0) * 100, outcome: (r.outcomeShare ?? 0) * 100, spend: (r.spendShare ?? 0) * 100 }));
  // one highlight: the row whose spend share most exceeds its outcome share
  const worst = [...data].sort((a, b) => (b.spend - b.outcome) - (a.spend - a.outcome))[0];
  const over = worst && worst.spend - worst.outcome > 0.5 ? worst : null;
  // a neutral title: the most expensive campaign is already the scatter's title on this screen; the red bar marks the gap
  const title = `Share of spend vs ${outcome}`;
  const ya = shareAxis(data.flatMap(r => [r.identified, r.outcome, r.spend]));
  return (
    <div className={`panel card ${className}`} data-testid="share-chart">
      <header className="card-header"><div className="ch-text"><h3>{title}<Info text={`Share of people who gave details, of ${outcome} and of spend, per ${by} (campaign-attributed people only). A ${by} whose ${outcome} share is well below its spend share is buying people who don't come; the red bar is the biggest such gap${over ? ` (${over.name}: ${over.spend.toFixed(0)}% of spend, ${over.outcome.toFixed(0)}% of ${outcome})` : ''}.`} /></h3></div>
        <div className="ch-actions"><AskButton about={{ section: 'channels-share', entities: [], asOf: st.s.asOf }} /></div></header>
        <div className="chart-legend"><span className="legend-chips" data-testid="share-legend">
          <span className="lchip"><i style={{ background: '#c9d3de' }} />Gave details</span><span className="lchip"><i style={{ background: '#1f4e79' }} />{outcome[0].toUpperCase() + outcome.slice(1)}</span>
          <span className="lchip"><i style={{ background: '#8a96a5' }} />Spend</span>{over && <span className="lchip"><i style={{ background: '#b3261e' }} />Biggest gap</span>}</span></div>
      <div className="chart" style={{ height: 240 }}><ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, left: 36, right: 8, bottom: 40 }}><CartesianGrid stroke="#eef0f3" vertical={false} />
          <XAxis dataKey="name" fontSize={11} interval={0} angle={-25} textAnchor="end" height={60} /><YAxis fontSize={11} unit="%" domain={ya.domain} ticks={ya.ticks} width={40} />
          <Tooltip formatter={(v: unknown) => `${Number(v).toFixed(1)}%`} />
          <Bar dataKey="identified" name="Share of people who gave details" fill="#c9d3de" isAnimationActive={false} />
          <Bar dataKey="outcome" name={`Share of ${outcome}`} fill="#1f4e79" isAnimationActive={false} />
          <Bar dataKey="spend" name="Share of spend" fill="#8a96a5" isAnimationActive={false}>
            {data.map(r => <Cell key={r.name} fill={over && r.name === over.name ? '#b3261e' : '#8a96a5'} />)}
          </Bar>
        </BarChart></ResponsiveContainer></div>
    </div>
  );
}

/** an estimate with a real minus sign (U+2212), never "- 63" */
const Signed = ({ v }: { v: number }) => (v < 0 ? <>−<Num v={-v} kind="assumption" /></> : <Num v={v} kind="assumption" />);

function Simulator({ st, className = '' }: { st: AppState; className?: string }) {
  const { s } = st;
  // default move: from the most expensive paid campaign (vs the average) to the cheapest other one
  const ranked = costRatios(s).sort((a, b) => b.ratio - a.ratio);
  const defFrom = ranked[0]?.c.campaign_id ?? s.campaigns.find(c => c.spend > 0)?.campaign_id ?? '';
  const defTo = ranked.length > 1 ? ranked[ranked.length - 1].c.campaign_id : s.campaigns.find(c => c.campaign_id !== defFrom)?.campaign_id ?? '';
  const [pickFrom, setFrom] = useState(defFrom);
  const [pickTo, setTo] = useState(defTo);
  const [amount, setAmount] = useState('10000');
  // a selection that is not a campaign of the active data (e.g. after a dataset change) falls back to the defaults
  const ids = new Set(s.campaigns.map(c => c.campaign_id));
  const from = ids.has(pickFrom) ? pickFrom : defFrom, to = ids.has(pickTo) ? pickTo : defTo;
  const result: SimResult | { error: string } | null = useMemo(() => {
    if (!from || !to) return null;
    if (from === to) return { error: 'Pick two different campaigns.' };
    try { return simulateReallocation(s, from, to, Number(amount)); } catch { return { error: 'This move cannot be estimated with the current data.' }; }
  }, [s, from, to, amount]);
  return (
    <div className={`panel card ${className}`} data-testid="simulator">
      <header className="card-header"><div className="ch-text"><h3>Budget-shift simulator<Info text="A planning estimate: every output rests on editable assumptions (diminishing returns per channel). Confirm with a 1–2 week holdout test before moving the full amount." /></h3></div>
        <div className="ch-actions"><AskButton about={{ section: 'channels-simulator', entities: [], asOf: s.asOf }} /></div></header>
      <div className="form-grid">
        <label>Move from<select value={from} onChange={e => setFrom(e.target.value)} data-testid="sim-from">{s.campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
        <label>Move to<select value={to} onChange={e => setTo(e.target.value)} data-testid="sim-to">{s.campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
        <label>Amount (₹)<input type="number" min={0} step={1000} value={amount} onChange={e => setAmount(e.target.value)} data-testid="sim-amount" /></label>
      </div>
      {result && 'error' in result && <div className="msg err">{result.error}</div>}
      {result && !('error' in result) && <>
        {result.warning && <div className="msg info">{result.warning}</div>}
        <div className="sim-result" data-testid="sim-result">
          <div>Visitors lost<b>{result.visitorsLost == null ? 'n/a' : <Num v={result.visitorsLost} kind="assumption" />}</b></div>
          <div>Visitors gained<b>{result.visitorsGained == null ? 'n/a' : <Num v={result.visitorsGained} kind="assumption" />}</b></div>
          <div>Net<b>{result.net == null || result.visitorsGained == null || result.visitorsLost == null ? 'n/a' : <Signed v={result.visitorsGained - result.visitorsLost} />}</b></div>
        </div>
        <details className="more" data-testid="sim-how"><summary>How this is estimated</summary>
          <ul className="hint" style={{ paddingLeft: 18 }}>{result.explanation.map(x => <li key={x}>{x}</li>)}</ul></details>
      </>}
    </div>
  );
}

/** Plan view: planned budget vs spend per campaign and what is left of the budget in force (never over budget). */
function PlanTable({ st }: { st: AppState }) {
  const p = planView(st.ws, st.s);
  const max = Math.max(1, ...p.rows.map(r => Math.max(r.planned, r.spent)));
  return (
    <table className="grid plan-table" data-testid="plan-table">
      <thead><tr><th>Campaign</th><th className="bar-col" aria-label="planned vs spent" /><th className="r">Spent</th><th className="r">Planned</th><th className="r">Plan status</th><th className="r" title="Base and stretch spend for this channel in the 2026 plan (Part 1)">2026 base / stretch <PlanBadge /></th></tr></thead>
      <tbody>
        {p.rows.map(r => (
          <tr key={r.id} title={st.ws.campaignMeta[r.id]?.planned_budget_inr == null ? 'No planned budget entered: the plan counts what is spent so far' : undefined}>
            <td>{r.name}</td>
            <td className="bar-col"><span className="plan-bar"><i className="planned" style={{ width: `${(r.planned / max) * 100}%` }} /><i className="spent" style={{ width: `${(Math.min(r.spent, max) / max) * 100}%` }} /></span></td>
            <td className="r"><Num v={r.spent} f="inr" /></td><td className="r"><Num v={r.planned} f="inr" /></td><td className="r hint">{r.status}</td>
            <td className="r" data-testid="plan-2026">{(() => { const ch = st.s.campaigns.find(c => c.campaign_id === r.id)?.channel; const pc = ch ? st.plan.channels[String(ch)] : undefined;
              if (!pc) return <span className="hint" title="This channel is not in the 2026 plan">not in plan</span>;
              const v = (x: number | null) => (x == null ? <span className="hint" title="Pending: Part 1 hand-off">pending</span> : <Num v={x} f="inr" kind="assumption" note="plan value" />);
              return <>{v(pc.base_spend_inr)} / {v(pc.stretch_spend_inr)}</>; })()}</td>
          </tr>))}
        <tr className="plan-total" data-testid="plan-unallocated"><td><b>Unallocated</b></td><td /><td /><td className="r"><b>{p.unallocated == null ? 'no budget in force' : <Num v={p.unallocated} f="inr" />}</b></td><td className="r hint">{p.budget == null ? '' : <>of <Num v={p.budget} f="inr" /></>}</td><td /></tr>
      </tbody>
    </table>
  );
}
