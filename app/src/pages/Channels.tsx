// Channels — the campaign owner's job: "how is my channel doing, and what should change?"
import { Fragment, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { diagnose, simulateReallocation, type Recommendation, type SimResult } from '../engine/insights';
import type { CampaignMetrics } from '../engine/metrics';
import { COST_LABELS, defaultCampaignOrder, outcomeShares, personaOfChannel, personaRollup } from '../engine/overview';
import type { AppState } from '../state/useApp';
import { fmt } from '../ui/format';
import { Mark, Num } from '../ui/Num';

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

  const cols: Col[] = [
    { key: 'name', label: 'Campaign', get: c => c.campaign_name },
    { key: 'identified', label: 'Identified', get: c => c.identified },
    { key: 'registered', label: 'Registered', get: c => c.registered },
    { key: 'confirmed', label: 'Confirmed', get: c => c.funnel.confirmed },
    { key: 'visitors', label: 'Visitors', get: c => c.visitors, title: 'verified visitors attributed to the campaign' },
    { key: 'show', label: 'Show-up', get: c => c.showRate, title: 'registered visitors ÷ registrations' },
    { key: 'cpr', label: 'Cost / reg.', get: c => c.cpr },
    { key: 'cpv', label: 'Cost / visitor', get: c => c.cpv },
    { key: 'shares', label: `Spend share vs ${post ? 'visitor' : 'registration'} share`, get: c => (c.spendShare ?? 0) - ((post ? c.visitorShare : c.regShare) ?? 0) },
    { key: 'momentum', label: 'Momentum', get: c => c.momentum, title: `registrations in the last ${s.assumptions.momentumWindowDays} days vs the ${s.assumptions.momentumWindowDays} days before` },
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
        <p data-testid="channels-benchmark">Decisions compare each campaign's {d.recommendations[0]?.metricUsed ?? 'cost per outcome'} with the benchmark ({COST_LABELS.benchmark}){' '}
          <Num v={post ? s.blended.cpv : s.blended.cpr} f="inr" note={COST_LABELS.explain} /> <span className="info" title={COST_LABELS.explain}>ⓘ</span>
          {' '}— not the same as the Overview's cost per visitor ({COST_LABELS.overall}).
          Thresholds are editable assumptions.{' '}
          {sort.key === 'default' ? <span className="hint" data-testid="default-sort">Sorted by decision severity, then cost per outcome.</span>
            : <button className="btn small" onClick={() => setSort({ key: 'default', dir: 1 })}>Default order</button>}</p>
      </div>

      {view === 'campaigns' && (
        <div className="panel" data-testid="channels-table">
          <table className="grid">
            <thead><tr>{head(cols[0], '')}<th>Channel · owner · persona</th>{cols.slice(1).map(c => head(c))}</tr></thead>
            <tbody>
              {rows.map(c => {
                const r = rec.get(c.campaign_id)!;
                const persona = personaOfChannel(String(c.channel), personas) ?? 'Unmapped';
                const outShare = post ? c.visitorShare : c.regShare;
                return (
                  <Fragment key={c.campaign_id}>
                    <tr onClick={() => setOpen(o => (o === c.campaign_id ? null : c.campaign_id))} style={{ cursor: 'pointer' }} data-testid={`row-${c.campaign_id}`}>
                      <td><b>{c.campaign_name}</b><span className="sub">{c.campaign_id}</span></td>
                      <td>{c.channel}<span className="sub">{c.owner_name} · <span className={persona === 'Unmapped' ? '' : ''} title="persona mapping is an assumption (Settings)">{persona}</span><Mark kind="assumption" note="persona mapping" /></span></td>
                      <td className="r"><Num v={c.identified} /></td>
                      <td className="r"><Num v={c.registered} /></td>
                      <td className="r"><Num v={c.funnel.confirmed} /></td>
                      <td className="r"><Num v={c.visitors} /></td>
                      <td className="r">{c.showRate == null ? <span className="hint">{post ? 'n/a' : 'n/a — before event'}</span> : <Num v={c.showRate} f="pct" />}</td>
                      <td className="r"><CostCell v={c.cpr} spend={c.spend} n={c.registered} /></td>
                      <td className="r"><CostCell v={c.cpv} spend={c.spend} pre={!post} n={c.visitors} /></td>
                      <td className="r"><Num v={c.spendShare} f="pct" /> vs <Num v={outShare} f="pct" /></td>
                      <td className="r">{post ? <span className="hint" title="Momentum compares registration windows; it is a pre-event signal and is not used for decisions once the event has started.">n/a — event started</span>
                        : c.momentum == null ? <span className="hint" title="no registrations in the previous window">n/a</span> : <Num v={c.momentum} f="pct" />}</td>
                      <td className="r"><span className={`decision ${r.decision}`} data-testid="decision">{r.decision}</span> <span className="hint">{open === c.campaign_id ? '▴' : '▾'}</span></td>
                    </tr>
                    {open === c.campaign_id && (
                      <tr className="expand"><td colSpan={12}>
                        <b>Why {r.decision}:</b> {r.reasons.join(' ')}
                        {' '}<span className="hint">({r.metricUsed}: {r.value == null ? 'n/a' : fmt(r.value, 'inr')} vs blended {r.benchmark == null ? 'n/a' : fmt(r.benchmark, 'inr')}; rule thresholds are assumptions<Mark kind="assumption" />)</span>
                        <div>Spend <Num v={c.spend} f="inr" /> · funnel: reached gate <Num v={c.funnel.reachedGate} />, admitted <Num v={c.funnel.admitted} />, attended without confirming <Num v={c.side.attendedWithoutConfirming} />, without registering <Num v={c.side.attendedWithoutRegistering} /></div>
                      </td></tr>)}
                  </Fragment>);
              })}
            </tbody>
          </table>
          <p className="hint">Click a row for the reasons. Email/engagement rates (not shown here) use each interaction's own campaign: {s.engagementAttribution}</p>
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
  const { outcome, rows } = useMemo(() => outcomeShares(st.s, by), [st.s, by]);
  const data = rows.map(r => ({ name: r.name, identified: (r.identifiedShare ?? 0) * 100, outcome: (r.outcomeShare ?? 0) * 100, spend: (r.spendShare ?? 0) * 100 }));
  return (
    <div className="panel" data-testid="share-chart">
      <header><h3>Share of identified vs share of {outcome}</h3><span className="hint">per {by}; campaign-attributed people only<Mark kind="data" /></span></header>
      <div className="chart" style={{ height: 280 }}><ResponsiveContainer>
        <BarChart data={data} margin={{ bottom: 40 }}><CartesianGrid stroke="#eef0f3" vertical={false} />
          <XAxis dataKey="name" fontSize={11} interval={0} angle={-25} textAnchor="end" height={60} /><YAxis fontSize={11} unit="%" />
          <Tooltip formatter={(v: unknown) => `${Number(v).toFixed(1)}%`} /><Legend verticalAlign="top" />
          <Bar dataKey="identified" name="Share of identified" fill="#9fb7cc" isAnimationActive={false} />
          <Bar dataKey="outcome" name={`Share of ${outcome}`} fill="#1f4e79" isAnimationActive={false} />
          <Bar dataKey="spend" name="Share of spend" fill="#d9a441" isAnimationActive={false} />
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
