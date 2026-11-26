import { fmt, type Fmt, type Kind } from './format';

// Every number on screen goes through <Num>, which always shows where it comes from:
//   D = data (computed from the active dataset + edits, as of the selected date)
//   A = assumption (an editable setting, plan or projection input — not observed)

const TIP: Record<Kind, string> = {
  data: 'data — computed from the active dataset (with your edits) as of the selected date',
  assumption: 'assumption — an editable setting, plan or projection input, not an observed fact',
};

export function Mark({ kind, note }: { kind: Kind; note?: string }) {
  return <span className={`mk mk-${kind}`} title={note ? `${TIP[kind]}. ${note}` : TIP[kind]}>{kind === 'data' ? 'D' : 'A'}</span>;
}

export function Num({ v, f = 'int', kind = 'data', note }: { v: number | null | undefined; f?: Fmt; kind?: Kind; note?: string }) {
  return <span className="n">{fmt(v, f)}<Mark kind={kind} note={v == null ? `${note ? note + '. ' : ''}Not available: the data can't produce this value` : note} /></span>;
}
