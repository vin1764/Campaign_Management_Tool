import { describe, expect, it } from 'vitest';
import { costAxis, niceStep, rateAxis, shareAxis } from '../chartAxes';

describe('fitted axes', () => {
  it('cost axis: 0 → max × 1.1 rounded up to a nice step, never fixed', () => {
    expect(costAxis([69, 81, 97, 108, 274, 337])).toEqual({ domain: [0, 400], ticks: [0, 100, 200, 300, 400] });
    expect(costAxis([56, 673, 2076]).domain[1]).toBeGreaterThanOrEqual(2076 * 1.1);
    expect(costAxis([56, 673, 2076]).domain[1]).toBeLessThanOrEqual(2076 * 1.1 + niceStep(2076 * 1.1));
    expect(costAxis([])).toEqual({ domain: [0, 1], ticks: [0, 1] });
  });
  it('rate axis: lowest − 10 points rounded down to a 10, up to 100%', () => {
    expect(rateAxis([0.5, 0.75, 0.86]).domain).toEqual([0.4, 1]);
    expect(rateAxis([0.35, 0.9]).domain).toEqual([0.2, 1]);
    expect(rateAxis([0.05]).domain).toEqual([0, 1]);
    for (const t of rateAxis([0.5, 0.9]).ticks) expect(t).toBeGreaterThanOrEqual(0.4);
  });
  it('padding is at most ~10% of the data range plus one rounding step', () => {
    const vs = [120, 340, 980];
    const { domain } = costAxis(vs);
    expect(domain[1] - 980).toBeLessThanOrEqual(980 * 0.1 + niceStep(980 * 1.1));
  });
});

describe('share axis', () => {
  it('rounds the largest share up to the next 10 points', () => {
    expect(shareAxis([12, 34]).domain).toEqual([0, 40]);
    expect(shareAxis([39.2]).domain).toEqual([0, 40]);
    expect(shareAxis([40]).domain).toEqual([0, 40]);
    expect(shareAxis([]).domain).toEqual([0, 10]);
  });
});
