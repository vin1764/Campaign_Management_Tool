// Channels — the campaign owner's job: "how is my channel doing, and what should change?"
import { Fragment, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { diagnose, simulateReallocation, type Recommendation, type SimResult } from '../engine/insights';
import type { CampaignMetrics } from '../engine/metrics';
import { COST_LABELS, defaultCampaignOrder, outcomeShares, personaOfChannel, personaRollup } from '../engine/overview';
import type { AppState } from '../state/useApp';
import { fmt } from '../ui/format';
import { Mark, Num } from '../ui/Num';
import { Details, Verdict } from '../ui/Layout';
import { channelsVerdict } from '../ui/verdicts';
import { decisionLabel, TIP } from '../ui/glossary';

type Col = { key: string; label: string; get: (c: CampaignMetrics, r?: Recommendation) => number | string | null; title?: string };

/** cost cell: null explained instead of shown as 0 */
function CostCell({ v, spend, pre, n }: { v: number | null; spend: number; pre?: boolean; n: number }) {
  if (v != null) return <Num v={v} f="inr" />;
  const why = spend <= 0 ? 'n/a — no spend' : pre ? 'n/a — before event' : n === 0 ? 'n/a — no outcomes' : 'n/a';
  return <span className="hint" title={why}>{why}<Mark kind="data" note={why} /></span>;
}

export function Channels({ st }: { st: AppState }) {
  const { s } = st;
  const d = useMemo(() => diagnose(s), [s]);
  const rec = useMemo(() => new Map(d.recommendations.map(r => [r.campaign_id, r])), [d]);
  const [view, setView] = useState<'campaigns' | 'personas'>('campaigns');
  // default: decision severity (STOP, FIX, KEEP, SCALE), then cost per outcome — never an all-zero column
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'default', dir: 1 });
  const [open, setOpen] = useState<string | null>(null);
  const post = s.phase !== 'pre-event';
  const personas = s.assumptions.personas;
  const costOf = (c: CampaignMetrics) => (post ? c.cpv : c.cpr);
  const outName = post ? 'Visitors' : 'Registrations';

  const cols: Col[] = [
    { key: 'name', label: 'Campaign', get: c => c.campaign_name },
    { key: 'spend', label: 'Spend', get: c => c.spend },
    { key: 'outcome', label: outName, get: c => (post ? c.visitors : c.registered), title: post ? 'visitors this campaign brought' : 'registrations this campaign brought' },
    { key: 'cost', label: post ? 'Cost / visitor' : 'Cost / registration', get: c => costOf(c) },
    { key: 'show', label: 'Turn-up rate', get: c => c.showRate, title: TIP.turnUp },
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
      {c.label}{sort.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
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
      <Verdict text={channelsVerdict(s, d.recommendations)} asOf={s.asOf} phase={s.phase} />

      <CostScatter st={st} rec={rec} />

      {view === 'campaigns' && (
        <div className="panel" data-testid="channels-table">
          <header><h3>Campaigns</h3>
            <span className="hint">{sort.key === 'default' ? <span data-testid="default-sort">Sorted by decision severity, then cost per outcome.</span>
              : <button className="btn small" onClick={() => setSort({ key: 'default', dir: 1 })}>Default order</button>} Click a row for the reasons and the full funnel.</span></header>
          <table className="grid">
            <thead><tr>{head(cols[0], '')}{cols.slice(1).map(c => head(c))}</tr></thead>
            <tbody>
              {rows.map(c => {
                const r = rec.get(c.campaign_id)!;
                const persona = personaOfChannel(String(c.channel), personas) ?? 'Unmapped';
                const outShare = post ? c.visitorShare : c.regShare;
                return (
                  <Fragment key={c.campaign_id}>
                    <tr onClick={() => setOpen(o => (o === c.campaign_id ? null : c.campaign_id))} style={{ cursor: 'pointer' }} data-testid={`row-${c.campaign_id}`}>
                      <td><b>{c.campaign_name}</b><span className="sub">{c.owner_name}</span></td>
                      <td className="r"><Num v={c.spend} f="inr" /></td>
                      <td className="r"><Num v={post ? c.visitors : c.registered} /></td>
                      <td className="r"><CostCell v={costOf(c)} spend={c.spend} pre={!post} n={post ? c.visitors : c.registered} /></td>
                      <td className="r">{c.showRate == null ? <span className="hint">{post ? 'n/a' : 'n/a — before event'}</span> : <Num v={c.showRate} f="pct" />}</td>
                      <td className="r"><span className={`decision ${r.decision}`} data-testid="decision" title={r.decision}>{decisionLabel(r.decision)}</span> <span className="hint">{open === c.campaign_id ? '▴' : '▾'}</span></td>
                    </tr>
                    {open === c.campaign_id && (
                      <tr className="expand"><td colSpan={6}>
                        <b>Why “{decisionLabel(r.decision)}”:</b> {r.reasons.join(' ')}
                        {' '}<span className="hint">({r.metricUsed}: {r.value == null ? 'n/a' : fmt(r.value, 'inr')} vs the average {r.benchmark == null ? 'n/a' : fmt(r.benchmark, 'inr')} across paid campaigns; rule thresholds are editable<Mark kind="assumption" />)</span>
                        <dl className="facts">
                          <div><dt>Channel · persona</dt><dd>{c.channel} · {persona}<Mark kind="assumption" note="persona mapping" /></dd></div>
                          <div><dt>Funnel</dt><dd>identified <Num v={c.identified} /> → registered <Num v={c.registered} /> → confirmed <Num v={c.funnel.confirmed} /> → reached gate <Num v={c.funnel.reachedGate} /> → admitted <Num v={c.funnel.admitted} /></dd></div>
                          <div><dt>Outside the funnel</dt><dd>attended without confirming <Num v={c.side.attendedWithoutConfirming} />, without registering <Num v={c.side.attendedWithoutRegistering} /></dd></div>
                          <div><dt>Costs</dt><dd>per registration <CostCell v={c.cpr} spend={c.spend} n={c.registered} /> · per visitor <CostCell v={c.cpv} spend={c.spend} pre={!post} n={c.visitors} /></dd></div>
                          <div><dt>Spend share vs {post ? 'visitor' : 'registration'} share</dt><dd><Num v={c.spendShare} f="pct" /> vs <Num v={outShare} f="pct" /></dd></div>
                          <div><dt>Momentum</dt><dd>{post ? 'n/a — event started' : c.momentum == null ? 'n/a' : <Num v={c.momentum} f="pct" />}</dd></div>
                        </dl>
                      </td></tr>)}
                  </Fragment>);
              })}
            </tbody>
          </table>
          <Details id="channels-notes" summary="How decisions and costs are compared">
            <p className="hint" data-testid="channels-benchmark">Decisions compare each campaign's {d.recommendations[0]?.metricUsed ?? 'cost per outcome'} with the {COST_LABELS.benchmark}{' '}
              <Num v={post ? s.blended.cpv : s.blended.cpr} f="inr" note={COST_LABELS.explain} /> — not the same as the Overview's cost per visitor ({COST_LABELS.overall}). Thresholds are editable assumptions (Settings).
              Email/engagement rates use each interaction's own campaign: {s.engagementAttribution}</p>
          </Details>
        </div>
      )}

      {view === 'personas' && <PersonaTable st={st} />}

      <div className="grid2e">
        <ShareChart st={st} by={view === 'personas' ? 'persona' : 'campaign'} />
        <Simulator st={st} />
      </div>
    </>
  );
}

const DECISION_COLOR: Record<string, string> = { STOP: '#b3261e', FIX: '#c98a00', KEEP: '#8a96a5', SCALE: '#1d7a46' };

/** Lead chart: cost per outcome (x) vs show-up / registration rate (y); bubble = spend; colour = decision; benchmark line. */
function CostScatter({ st, rec }: { st: AppState; rec: Map<string, Recommendation> }) {
  const { s } = st;
  const post = s.phase !== 'pre-event';
  const bench = post ? s.blended.cpv : s.blended.cpr;
  const pts = s.campaigns.map(c => ({ id: c.campaign_id, name: c.campaign_name, x: post ? c.cpv : c.cpr, y: post ? c.showRate : c.regRate, z: Math.max(0, c.spend), decision: rec.get(c.campaign_id)?.decision ?? 'KEEP' }));
  const plotted = pts.filter(p => p.x != null && p.y != null && Number.isFinite(p.x) && Number.isFinite(p.y)) as { id: string; name: string; x: number; y: number; z: number; decision: string }[];
  const left = pts.filter(p => !plotted.includes(p as never));
  const yName = post ? 'Turn-up rate' : 'Registration rate';
  const title = scatterTitle(plotted, bench, post);
  // labels only on outliers (not SCALE, cheapest, most expensive, best and worst rate) and the hovered bubble
  const [hover, setHover] = useState<string | null>(null);
  const outliers = new Set<string>();
  if (plotted.length) {
    for (const p of plotted) if (p.decision !== 'SCALE') outliers.add(p.name);
    const by = (f: (p: (typeof plotted)[number]) => number) => [...plotted].sort((a, b) => f(a) - f(b));
    outliers.add(by(p => p.x)[0].name); outliers.add(by(p => -p.x)[0].name); outliers.add(by(p => p.y)[0].name); outliers.add(by(p => -p.y)[0].name);
  }
  // labels on every point, without overlaps: each label takes the first free spot around its bubble
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  // pass 1 (invisible): every bubble's box, so labels avoid bubbles as well as each other
  const collect = (props: { x?: number | string; y?: number | string; width?: number | string }) => {
    const r = Number(props.width ?? 0) / 2;
    placed.push({ x: Number(props.x) + r, y: Number(props.y) + r, w: 2 * r + 2, h: 2 * r + 2 });
    return null;
  };
  const label = (props: { x?: number | string; y?: number | string; width?: number | string; value?: unknown; parentViewBox?: { width?: number; height?: number } }) => {
    const cx = Number(props.x) + Number(props.width ?? 0) / 2, cy = Number(props.y) + Number(props.width ?? 0) / 2, r = Number(props.width ?? 0) / 2;
    const text = String(props.value ?? ''), w = text.length * 6.2 + 4, h = 13;
    if (!outliers.has(text) && text !== hover) return null;
    const tries: [number, number][] = [[0, -r - 8], [0, r + 14], [r + 4 + w / 2, 4], [-r - 4 - w / 2, 4], [0, -r - 22], [0, r + 28], [r + 4 + w / 2, -12], [-r - 4 - w / 2, 18], [r + 8 + w / 2, -26], [-r - 8 - w / 2, 30], [0, -r - 36], [0, r + 42]];
    const W = props.parentViewBox?.width ?? Infinity, H = props.parentViewBox?.height ?? Infinity;
    const outside = (bx: number, by: number) => by - h < 2 || by > H - 50 || bx - w / 2 < 70 || bx + w / 2 > W - 4; // stay inside the plot
    const hit = (bx: number, by: number) => outside(bx, by) || placed.some(q => Math.abs(q.x - bx) < (q.w + w) / 2 && Math.abs(q.y - by) < (q.h + h) / 2);
    const k = tries.findIndex(([tx, ty]) => !hit(cx + tx, cy + ty));
    const [dx, dy] = tries[k < 0 ? 0 : k];
    placed.push({ x: cx + dx, y: cy + dy - 4, w, h });
    const far = k >= 4; // beyond the four nearest spots: a leader line shows which bubble the label belongs to
    return <g>{far && <line x1={cx} y1={cy} x2={cx + dx} y2={cy + dy + (dy < 0 ? 3 : -11)} stroke="#8a96a5" strokeWidth={1} />}
      <text x={cx + dx} y={cy + dy} textAnchor="middle" fontSize={11} fill="#3b4656">{text}</text></g>;
  };
  return (
    <div className="panel card" data-testid="cost-scatter">
      <header><h3>{title}</h3><span className="hint">Bubble = spend · colour = decision · dashed line = average cost across paid campaigns · hover a bubble for its details{bench != null ? ` (${fmt(bench, 'inr')})` : ''}</span></header>
      {plotted.length ? <div className="chart" style={{ height: 300 }}><ResponsiveContainer>
        <ScatterChart margin={{ top: 24, right: 30, bottom: 20, left: 10 }}>
          <CartesianGrid stroke="#eef0f3" />
          <XAxis type="number" dataKey="x" name={post ? 'Cost per visitor' : 'Cost per registration'} tickFormatter={(v: number) => fmt(v, 'inr')} fontSize={11}
            domain={[0, (max: number) => Math.ceil(max * 1.15)]}
            label={{ value: post ? 'Cost per visitor →' : 'Cost per registration →', position: 'insideBottom', offset: -10, fontSize: 11 }} />
          <YAxis type="number" dataKey="y" name={yName} tickFormatter={(v: number) => fmt(v, 'pct')} fontSize={11} domain={[0, 1]} label={{ value: `${yName} →`, angle: -90, position: 'insideLeft', fontSize: 11 }} />
          <ZAxis type="number" dataKey="z" range={[60, 900]} name="Spend" />
          {bench != null && <ReferenceLine x={bench} stroke="#5d6b7c" strokeDasharray="5 4" />}
          <Tooltip cursor={false} content={({ active, payload }) => {
            const p = active && payload?.[0]?.payload as (typeof plotted)[number] | undefined;
            if (!p) return null;
            return <div className="tip" data-testid="scatter-tip"><b>{p.name}</b><div>{post ? 'Cost per visitor' : 'Cost per registration'} {fmt(p.x, 'inr')}{bench ? ` (${(p.x / bench).toFixed(1)}× the average)` : ''}</div>
              <div>{yName} {fmt(p.y, 'pct1')} · spend {fmt(p.z, 'inr')}</div><div>Decision <span className={`decision ${p.decision}`}>{decisionLabel(p.decision)}</span></div></div>;
          }} />
          <Scatter data={plotted} isAnimationActive={false} onMouseEnter={(d: unknown) => setHover((d as { name?: string })?.name ?? null)} onMouseLeave={() => setHover(null)}>
            {plotted.map(p => <Cell key={p.id} fill={DECISION_COLOR[p.decision]} fillOpacity={0.75} />)}
            <LabelList dataKey="name" content={collect as never} />
            <LabelList dataKey="name" content={label as never} />
          </Scatter>
        </ScatterChart></ResponsiveContainer></div>
        : <p className="hint">Nothing to plot yet: no campaign has both a cost and a rate at this date.</p>}
      {left.length > 0 && <p className="hint">Not plotted (no cost or no rate at this date): {left.map(p => p.name).join(', ')}.</p>}
    </div>
  );
}

/** "<cheapest> gets the most for the money; <most expensive> costs N× the benchmark" — computed. */
function scatterTitle(pts: { name: string; x: number; y: number }[], bench: number | null, post: boolean): string {
  if (pts.length < 2 || bench == null || !(bench > 0)) return post ? 'Cost per visitor vs turn-up rate, by campaign' : 'Cost per registration vs registration rate, by campaign';
  const byCost = [...pts].sort((a, b) => a.x - b.x);
  const lo = byCost[0], hi = byCost[byCost.length - 1];
  return `${hi.name} costs ${(hi.x / bench).toFixed(1)}× the average; ${lo.name} only ${(lo.x / bench).toFixed(1)}×`;
}

function PersonaTable({ st }: { st: AppState }) {
  const { s } = st;
  const { rows, configuredButAbsent } = useMemo(() => personaRollup(s), [s]);
  const post = s.phase !== 'pre-event';
  return (
    <div className="panel" data-testid="persona-table">
      <header><h3>Personas</h3><span className="hint">Campaigns grouped by channel id → persona ({s.assumptions.personaSource}; edit in Settings). Unmapped channels are never dropped.</span></header>
      <table className="grid">
        <thead><tr><th>Persona</th><th>Campaigns</th><th className="r">Identified</th><th className="r">Registered</th><th className="r">Confirmed</th><th className="r">Visitors</th><th className="r">Show-up</th><th className="r">Spend</th><th className="r">Cost / visitor</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.persona}>
              <td><b>{r.persona}</b><Mark kind="assumption" note="persona mapping" />{r.kind === 'unmapped' && <span className="sub">channels not in any persona: {r.channels.join(', ')}</span>}{r.kind === 'walk-ins' && <span className="sub">walk-ins and other visitors with no campaign</span>}</td>
              <td>{r.kind === 'walk-ins' ? <span className="hint">—</span> : r.campaigns.map(c => c.name).join(', ') || <span className="hint">none in this dataset</span>}</td>
              <td className="r"><Num v={r.identified} /></td>
              <td className="r">{r.registered == null ? <span className="hint">—</span> : <Num v={r.registered} />}</td>
              <td className="r">{r.confirmed == null ? <span className="hint">—</span> : <Num v={r.confirmed} />}</td>
              <td className="r"><Num v={r.visitors} /></td>
              <td className="r">{r.showRate == null ? <span className="hint">{r.kind === 'walk-ins' ? '—' : post ? 'n/a' : 'n/a — before event'}</span> : <Num v={r.showRate} f="pct" />}</td>
              <td className="r"><Num v={r.spend} f="inr" /></td>
              <td className="r">{r.cpv == null ? <span className="hint">{r.spend <= 0 ? 'n/a — no spend' : post ? 'n/a' : 'n/a — before event'}</span> : <Num v={r.cpv} f="inr" />}</td>
            </tr>))}
        </tbody>
      </table>
      {configuredButAbsent.length > 0 && <p className="hint">Mapped in Settings but not present in this dataset: {configuredButAbsent.join(', ')}.</p>}
    </div>
  );
}

function ShareChart({ st, by }: { st: AppState; by: 'campaign' | 'persona' }) {
  const { outcome: outcomeRaw, rows } = useMemo(() => outcomeShares(st.s, by), [st.s, by]);
  const outcome = outcomeRaw === 'verified visitors' ? 'visitors' : outcomeRaw;
  const data = rows.map(r => ({ name: r.name, identified: (r.identifiedShare ?? 0) * 100, outcome: (r.outcomeShare ?? 0) * 100, spend: (r.spendShare ?? 0) * 100 }));
  // one highlight: the row whose spend share most exceeds its outcome share
  const worst = [...data].sort((a, b) => (b.spend - b.outcome) - (a.spend - a.outcome))[0];
  const over = worst && worst.spend - worst.outcome > 0.5 ? worst : null;
  const title = over ? `${over.name} takes ${over.spend.toFixed(0)}% of spend but brings ${over.outcome.toFixed(0)}% of ${outcome}` : `Spend share is in line with ${outcome} share for every ${by}`;
  return (
    <div className="panel" data-testid="share-chart">
      <header><h3>{title}</h3><span className="hint">Share of people who gave details, {outcome} and spend per {by}; campaign-attributed people only</span></header>
      <div className="chart" style={{ height: 280 }}><ResponsiveContainer>
        <BarChart data={data} margin={{ bottom: 40 }}><CartesianGrid stroke="#eef0f3" vertical={false} />
          <XAxis dataKey="name" fontSize={11} interval={0} angle={-25} textAnchor="end" height={60} /><YAxis fontSize={11} unit="%" />
          <Tooltip formatter={(v: unknown) => `${Number(v).toFixed(1)}%`} /><Legend verticalAlign="top" />
          <Bar dataKey="identified" name="Share of people who gave details" fill="#c9d3de" isAnimationActive={false} />
          <Bar dataKey="outcome" name={`Share of ${outcome}`} fill="#1f4e79" isAnimationActive={false} />
          <Bar dataKey="spend" name="Share of spend" fill="#8a96a5" isAnimationActive={false}>
            {data.map(r => <Cell key={r.name} fill={over && r.name === over.name ? '#b3261e' : '#8a96a5'} />)}
          </Bar>
        </BarChart></ResponsiveContainer></div>
      <p className="hint">A campaign whose outcome share is well below its spend share is buying people who don't come.</p>
    </div>
  );
}

function Simulator({ st }: { st: AppState }) {
  const { s } = st;
  const paid = s.campaigns.filter(c => c.spend > 0);
  const [from, setFrom] = useState(paid[0]?.campaign_id ?? '');
  const [to, setTo] = useState(s.campaigns.find(c => c.campaign_id !== (paid[0]?.campaign_id ?? ''))?.campaign_id ?? '');
  const [amount, setAmount] = useState('10000');
  const result: SimResult | { error: string } | null = useMemo(() => {
    if (!from || !to) return null;
    try { return simulateReallocation(s, from, to, Number(amount)); } catch (e) { return { error: (e as Error).message }; }
  }, [s, from, to, amount]);
  return (
    <div className="panel" data-testid="simulator">
      <header><h3>Budget-shift simulator</h3><span className="hint">Planning estimate — every output is an assumption<Mark kind="assumption" /></span></header>
      <div className="form-grid">
        <label>Move from<select value={from} onChange={e => setFrom(e.target.value)} data-testid="sim-from">{s.campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
        <label>Move to<select value={to} onChange={e => setTo(e.target.value)} data-testid="sim-to">{s.campaigns.map(c => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
        <label>Amount (₹)<input type="number" min={0} step={1000} value={amount} onChange={e => setAmount(e.target.value)} data-testid="sim-amount" /></label>
      </div>
      {result && 'error' in result && <div className="msg err">{result.error}</div>}
      {result && !('error' in result) && <>
        {result.warning && <div className="msg info">{result.warning}</div>}
        <div className="sim-result" data-testid="sim-result">
          <div>Visitors lost<b>{result.visitorsLost == null ? 'n/a' : <Num v={-result.visitorsLost} kind="assumption" />}</b></div>
          <div>Visitors gained<b>{result.visitorsGained == null ? 'n/a' : <Num v={result.visitorsGained} kind="assumption" />}</b></div>
          <div>Net<b>{result.net == null ? 'n/a' : <Num v={result.net} kind="assumption" />}</b></div>
        </div>
        <p className="hint">Moving <Num v={result.amount} f="inr" /> from {result.from} to {result.to}{s.phase === 'pre-event' ? ' (expected visitors)' : ''}.</p>
        <ul className="hint" style={{ paddingLeft: 18 }}>{result.explanation.map(x => <li key={x}>{x}</li>)}</ul>
      </>}
    </div>
  );
}
