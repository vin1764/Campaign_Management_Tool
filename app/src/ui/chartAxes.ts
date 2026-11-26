// Fitted chart axes (clutter budget): never fixed, never more than ~10% padding beyond the data.
// Pure functions, so every dataset and date gets axes computed from its own values.

/** A "nice" step (1, 2, 2.5 or 5 × 10^k) that splits `span` into about `target` ticks. */
export function niceStep(span: number, target = 5): number {
  if (!(span > 0) || !Number.isFinite(span)) return 1;
  const raw = span / target, mag = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find(m => m * mag >= raw) ?? 10) * mag;
}

/** x from 0 to (max × 1.1) rounded UP to a nice step; ticks on that step. */
export function costAxis(values: number[]): { domain: [number, number]; ticks: number[] } {
  const max = Math.max(0, ...values.filter(Number.isFinite));
  if (!(max > 0)) return { domain: [0, 1], ticks: [0, 1] };
  const step = niceStep(max * 1.1);
  const top = Math.ceil((max * 1.1) / step) * step;
  const ticks: number[] = []; for (let v = 0; v <= top + 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { domain: [0, top], ticks };
}

/** y (a rate 0..1) from (lowest − 10 points, rounded DOWN to a 10) to 100%; ticks every 10 or 20 points. */
export function rateAxis(values: number[]): { domain: [number, number]; ticks: number[] } {
  const vs = values.filter(Number.isFinite);
  const lo = vs.length ? Math.max(0, Math.floor((Math.min(...vs) - 0.1) * 10 + 1e-9) / 10) : 0;
  const span = 1 - lo, step = span > 0.5 ? 0.2 : 0.1;
  const ticks: number[] = []; for (let v = 1; v >= lo - 1e-9; v -= step) ticks.unshift(Math.round(v * 100) / 100);
  if (ticks[0] > lo + 1e-9) ticks.unshift(lo);
  return { domain: [lo, 1], ticks };
}

/** a share axis in % (0–100 values): 0 to the max rounded UP to the next 10 points, ticks every 10 */
export function shareAxis(values: number[]): { domain: [number, number]; ticks: number[] } {
  const max = Math.max(0, ...values.filter(Number.isFinite));
  const top = Math.min(100, Math.max(10, Math.ceil(max / 10 - 1e-9) * 10));
  const ticks: number[] = []; for (let v = 0; v <= top; v += 10) ticks.push(v);
  return { domain: [0, top], ticks };
}
