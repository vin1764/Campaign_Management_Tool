// The funnel in plain words, shared by Overview and Diagnose: each step with people Lost, % lost (of the step before)
// and Could gain (+N visitors if the step matched our best channel — an estimate). The row with the largest Could gain
// is highlighted (the only highlight). Presentation only: every value comes from funnelSteps() / bottleneckStrip().
import type { BottleneckStep } from '../engine/diagnosis';
import type { FunnelStep } from '../engine/overview';
import { Num } from './Num';
import { TIP } from './glossary';
import { Info } from './Layout';

const STEP_TO: Record<string, string> = { registered: 'Registered', confirmed: 'Confirmed', reachedGate: 'Came', admitted: 'Let in' };

export function FunnelTable({ steps, strip, detail = false, minPeople }: { steps: FunnelStep[]; strip: BottleneckStep[]; detail?: boolean; minPeople?: number }) {
  // compact (Overview): only the four steps, no People column — the tiles already show the totals
  const people = steps.filter(x => x.unit === 'people').slice(detail ? 0 : 1);
  const top = strip.find(b => b.top) ?? null;
  return (
    <table className="grid funnel-table" data-testid="funnel-table">
      <thead><tr>
        <th>Step</th>{detail && <th className="r">People</th>}
        {detail && <th className="r">Rate</th>}{detail && <th>Best channel</th>}
        {detail ? <><th className="r">Lost</th><th className="r">% lost</th></> : <th className="r" title="People lost at this step · share of the people who entered it">Lost</th>}
        <th className="r">Could gain<Info text={TIP.couldGain} /></th>
      </tr></thead>
      <tbody>{people.map(x => {
        const b = strip.find(s => s.to === STEP_TO[x.key]);
        const hot = !!b && b === top;
        const lost = b ? b.entering - b.exiting : null;
        return (
          <tr key={x.key} className={hot ? 'hot step' : b ? 'step' : ''} data-testid={hot ? 'top-step' : b ? 'bottleneck-step' : undefined}>
            <td title={b ? `${x.label}. ${TIP.nested}` : `${TIP.identified} (from campaigns; walk-ins counted separately)`}>{b ? `${b.from} → ${b.to}` : x.label}</td>
            {x.value == null ? <td className="r hint" colSpan={detail ? 6 : 2}>{x.note}</td> : <>
              {detail && <td className="r"><Num v={x.value} /></td>}
              {detail && <td className="r">{b?.rate == null ? '—' : <Num v={b.rate} f="pct1" />}</td>}
              {detail && <td>{b?.best ? <>{b.best.campaign_name} <span className="hint"><Num v={b.best.rate} f="pct" /></span></> : b ? <span className="hint" title={minPeople ? `no channel with at least ${minPeople} people at this step` : undefined}>—</span> : ''}</td>}
              {detail ? <>
                <td className="r">{lost == null ? '' : <Num v={lost} />}</td>
                <td className="r">{b && b.entering > 0 ? <Num v={(lost ?? 0) / b.entering} f="pct1" /> : ''}</td>
              </> : <td className="r">{lost == null ? '' : <><Num v={lost} />{b && b.entering > 0 && <span className="pct-muted"> · <Num v={lost / b.entering} f="pct1" /></span>}</>}</td>}
              <td className="r">{b?.recoverable == null ? (b ? '—' : '') : <>+<Num v={Math.round(b.recoverable)} kind="assumption" note={TIP.couldGain} /></>}</td>
            </>}
          </tr>);
      })}</tbody>
    </table>
  );
}
