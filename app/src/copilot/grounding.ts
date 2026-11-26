// Client-side grounding check: every number in the answer should appear in (or round from) a tool result of the same
// turn, or in the user's question. Tolerates rounding, %, ₹, Indian digit grouping, lakh / crore / k, × and pp.

export interface NumberCheck { text: string; found: boolean }
export interface Grounding { numbers: NumberCheck[]; missing: string[]; checked: number; grounded: boolean }

const NUM = /(₹\s?)?(-?\d[\d,]*(?:\.\d+)?)\s*(%|pp\b|×|x\b|lakhs?\b|L\b|crores?\b|cr\b|k\b)?/gi;

interface Parsed { text: string; candidates: { value: number; tol: number }[]; ignorable: boolean }

function parse(input: string, strict: boolean): Parsed[] {
  const out: Parsed[] = [];
  // ISO dates / times are not quantities: blank them out (same length, so positions stay valid)
  const text = strict ? input.replace(/\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:[+-]\d{2}:\d{2}|Z)?)?\b|\b\d{1,2}:\d{2}\b/g, m => ' '.repeat(m.length)) : input;
  for (const m of text.matchAll(NUM)) {
    const full = m[0], idx = m.index ?? 0;
    const before = text.slice(Math.max(0, idx - 1), idx), after = text.slice(idx + full.length, idx + full.length + 1);
    const raw = m[2].replace(/,/g, '');
    const unit = (m[3] ?? '').toLowerCase();
    const base = Number(raw);
    if (!Number.isFinite(base)) continue;
    const decimals = (raw.split('.')[1] ?? '').length;
    const half = 0.5 * 10 ** -decimals;
    // dates (2025-04-20), times, ids like C01 / K-101 / R0001 / P-00012, versions "v3", ordinals "Part 1"
    const inDate = /^\d{4}$/.test(raw) && (after === '-' || /-\d{2}-?$/.test(text.slice(Math.max(0, idx - 3), idx)));
    const dateTail = /\d{4}-\d{0,2}$/.test(text.slice(Math.max(0, idx - 8), idx)) && before === '-';
    const isId = /[A-Za-z]/.test(before) || (before === '-' && /[A-Za-z]-$/.test(text.slice(Math.max(0, idx - 2), idx))) || after === ':' && /^\d{1,2}$/.test(raw);
    const small = !m[1] && !unit && Number.isInteger(base) && Math.abs(base) <= 10;
    // NOTE: no "looks like a year" exemption — a count such as 2050 must be checked like any other number.
    // Real years pass because ISO dates are blanked out and event names (e.g. "Fest 2025") are in the tool results.
    const ignorable = strict && (inDate || dateTail || isId || small);
    const c: { value: number; tol: number }[] = [];
    if (unit === '%') { c.push({ value: base / 100, tol: half / 100 }, { value: base, tol: half }); }
    else if (unit.startsWith('lakh') || unit === 'l') c.push({ value: base * 1e5, tol: half * 1e5 });
    else if (unit.startsWith('crore') || unit === 'cr') c.push({ value: base * 1e7, tol: half * 1e7 });
    else if (unit === 'k') c.push({ value: base * 1e3, tol: half * 1e3 });
    else c.push({ value: base, tol: half });
    out.push({ text: full.trim(), candidates: c, ignorable });
  }
  return out;
}

/** Every number found anywhere in the tool results (numeric leaves and numbers inside strings). */
export function numbersIn(x: unknown, acc: number[] = []): number[] {
  if (typeof x === 'number' && Number.isFinite(x)) acc.push(x);
  else if (typeof x === 'string') for (const p of parse(x, false)) for (const c of p.candidates) acc.push(c.value);
  else if (Array.isArray(x)) for (const v of x) numbersIn(v, acc);
  else if (x && typeof x === 'object') for (const v of Object.values(x)) numbersIn(v, acc);
  return acc;
}

export function checkGrounding(answer: string, toolResults: unknown[], question = ''): Grounding {
  const known = numbersIn([toolResults, question]);
  const numbers: NumberCheck[] = [];
  for (const p of parse(answer, true)) {
    if (p.ignorable) continue;
    const found = p.candidates.some(c => known.some(k => Math.abs(k - c.value) <= c.tol + 1e-9 || Math.abs(Math.abs(k) - Math.abs(c.value)) <= c.tol + 1e-9));
    numbers.push({ text: p.text, found });
  }
  const missing = numbers.filter(n => !n.found).map(n => n.text);
  return { numbers, missing, checked: numbers.length, grounded: missing.length === 0 };
}
