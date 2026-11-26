import { fmt, type Fmt, type Kind } from './format';

// Every number on screen goes through <Num>. Data is the default and carries no badge: hover any number for its
// source. Only values that rest on an ASSUMPTION (projection, simulator, persona mapping, settings) show an "A".

const TIP: Record<Kind, string> = {
  data: 'Data: computed from the active dataset (with your edits) as of the selected date',
  assumption: 'Assumption: an editable setting, plan or projection input, not an observed fact',
};

/** The "A" marker. A data marker renders nothing (data is the default); kept so callers can be explicit. */
export function Mark({ kind, note }: { kind: Kind; note?: string }) {
  if (kind === 'data') return null;
  return <span className="mk mk-assumption" title={note ? `${TIP.assumption}. ${note}` : TIP.assumption}>A</span>;
}

export function Num({ v, f = 'int', kind = 'data', note }: { v: number | null | undefined; f?: Fmt; kind?: Kind; note?: string }) {
  const tip = `${TIP[kind]}${v == null ? `. ${note ? note + '. ' : ''}Not available: the data can't produce this value` : note ? `. ${note}` : ''}`;
  return <span className="n" title={tip}>{fmt(v, f)}{kind === 'assumption' && <Mark kind="assumption" note={note} />}</span>;
}
