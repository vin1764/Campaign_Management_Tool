export type Fmt = 'int' | 'inr' | 'pct' | 'pct1' | 'dec1' | 'x2';
export type Kind = 'data' | 'assumption';

export function fmt(v: number | null | undefined, f: Fmt = 'int'): string {
  if (v == null || !Number.isFinite(v)) return 'n/a';
  switch (f) {
    case 'int': return Math.round(v).toLocaleString('en-IN');
    case 'inr': return `₹${Math.round(v).toLocaleString('en-IN')}`;
    case 'pct': return `${(v * 100).toFixed(0)}%`;
    case 'pct1': return `${(v * 100).toFixed(1)}%`;
    case 'dec1': return v.toFixed(1);
    case 'x2': return `${v.toFixed(2)}×`;
  }
}

export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : iso;
};
