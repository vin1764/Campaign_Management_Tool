import { describe, expect, it } from 'vitest';
import { initials, shortDate } from '../listFormat';
describe('list formatters', () => {
  it('short dates and initials', () => {
    expect(shortDate('2025-04-12')).toBe('12 Apr');
    expect(shortDate(null)).toBe('');
    expect(initials('Nisha Rao')).toBe('NR');
    expect(initials('Growth lead')).toBe('GL');
    expect(initials('')).toBe('?');
  });
});
