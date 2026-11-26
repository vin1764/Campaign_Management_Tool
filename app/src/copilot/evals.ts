// Copilot evaluation helpers, shared by the offline test (evals.test.ts) and the live runner (npm run eval).
// Expected numbers are NEVER typed into docs/copilot-evals.json: each expectation names a tool and a path into its
// result, and the ENGINE computes the value on the evaluation dataset at run time.

import { addDays, buildDataset, istDate, type Dataset, type Edit, type SourcePack } from '../engine/data';
import { deleteCheckinEdit, endOfDayIST, statusEdit } from '../engine/edits';
import { snapshot, statusAsOf } from '../engine/metrics';
import { seedWorkspace } from '../engine/workspace';
import { calculate } from '../engine/query';
import { checkGrounding } from './grounding';
import type { Turn } from './loop';
import { executeTool, type ToolContext } from './tools';

export interface EvalExpectation { tool: string; args?: Record<string, unknown>; path?: string; expr?: string; kind?: 'number' | 'text' }
export interface EvalEdit { type: 'cancel_confirmed_registrations' | 'remove_admissions'; count: number }
export interface EvalCase {
  id: string; category: 'lookup' | 'calculation' | 'comparison' | 'diagnosis' | 'recommendation' | 'after-edit' | 'follow-up' | 'cannot-answer' | 'execution';
  question: string; as_of: 'latest' | 'pre-event' | 'first-event-day';
  expect_tools: string[]; expect: EvalExpectation[];
  edits?: EvalEdit[]; follow_up_of?: string; expect_admits_missing?: boolean; expect_proposal?: boolean; notes?: string;
  /** a "why" question: two-part answer (correlates from the data / what the data cannot establish + Assumption + test), staying on `stage` first */
  expect_why?: { stage?: keyof typeof STAGE_WORDS };
}

/** How each funnel stage is talked about, to check that a "why" answer starts with the stage that was asked. */
export const STAGE_WORDS = {
  'show-up': /reached the gate|confirmed\s*(→|->|to)\s*(reached|came)|show.?up|turn(ed)?.?up|came to the (event|fest)|didn.t come|attend/i,
  registration: /\b(identified|gave details)\s*(→|->|to)\s*registered\b|\bnot registering\b|\bnever finished\b|\bform (start|abandon)|didn.t register/i,
  confirmation: /\bregistered\s*(→|->|to)\s*confirmed\b|\bunconfirmed\b|\bwaitlist/i,
} as const;

/** The checks for a "why" answer (rule 14 of the system prompt). */
export function whyChecks(c: EvalCase, turn: Turn): EvalScore['checks'] {
  if (!c.expect_why) return [];
  const a = turn.answer ?? '';
  const used = turn.steps.map(s => s.name);
  const schema = turn.steps.find(s => s.name === 'get_schema')?.result as { not_in_data?: { concept: string }[] } | undefined;
  const concepts = (schema?.not_in_data ?? []).map(x => x.concept.toLowerCase());
  const out: EvalScore['checks'] = [
    { name: 'why: correlates from the data (labelled, grounded, with numbers)', pass: /what the data shows|from the data/i.test(a) && !!turn.grounding?.grounded && (turn.grounding?.checked ?? 0) > 0, detail: `${turn.grounding?.checked ?? 0} numbers checked` },
    { name: 'why: says what the data cannot establish, via get_schema', pass: used.includes('get_schema') && (/cannot establish|not recorded|does not (contain|record)|no .{0,30}(field|survey)/i.test(a) || concepts.some(k => a.toLowerCase().includes(k.split(' (')[0]))), detail: used.join(', ') },
    { name: 'why: hypothesis labelled Assumption, with how to test it', pass: /assumption/i.test(a) && /\b(test|a\/b|survey|pilot|experiment|measure)\b/i.test(a), detail: '' },
  ];
  const st = c.expect_why.stage;
  if (st) {
    const at = (re: RegExp) => { const m = re.exec(a); return m ? m.index : Infinity; };
    const asked = at(STAGE_WORDS[st]);
    const others = Math.min(...Object.entries(STAGE_WORDS).filter(([k]) => k !== st).map(([, re]) => at(re)));
    out.push({ name: `why: stays on the asked stage (${st}) first`, pass: asked < Infinity && asked <= others, detail: `asked at ${asked}, other stages at ${others}` });
  }
  return out;
}
export interface EvalFile { version: number; description: string; cases: EvalCase[] }

export function resolveAsOf(ds: Dataset, k: EvalCase['as_of']): string {
  const start = istDate(ds.event.event_starts_at);
  return k === 'latest' ? istDate(ds.event.history_end) : k === 'pre-event' ? addDays(start, -1) : start;
}

/** Deterministic, data-agnostic edits ("cancel the first N confirmed registrations", "remove N verified admissions"). */
export function evalEdits(ds: Dataset, asOf: string, edits: EvalEdit[] = []): Edit[] {
  const who = { by: 'user' as const, actor: 'eval', now: '2000-01-01T00:00:00.000Z' };
  const out: Edit[] = [];
  for (const e of edits) {
    if (e.type === 'cancel_confirmed_registrations') {
      const st = statusAsOf(ds, asOf);
      for (const r of ds.tables.registrations.filter(r => st.get(r.registration_id)?.status === 'confirmed').slice(0, e.count))
        out.push(statusEdit(ds, r.registration_id, 'cancelled', endOfDayIST(asOf), who));
    } else {
      const adm = ds.tables.checkins.filter(c => c.result === 'admitted' && c.verification === 'verified');
      const once = adm.filter(c => adm.filter(x => x.person_id === c.person_id).length === 1).slice(0, e.count);
      for (const c of once) out.push(deleteCheckinEdit(ds, c.event_id, who));
    }
  }
  return out;
}

const cache = new WeakMap<SourcePack, Map<string, ToolContext>>();

/** Context for one case: dataset (+ the case's edits) at the case's as-of date, with a seeded workspace. Cached. */
export function evalContext(pack: SourcePack, c: EvalCase, label: string): ToolContext {
  if (!cache.has(pack)) cache.set(pack, new Map());
  const key = JSON.stringify([c.as_of, c.edits ?? [], label]);
  const hit = cache.get(pack)!.get(key);
  if (hit) return hit;
  const ctx = buildContext(pack, c, label);
  cache.get(pack)!.set(key, ctx);
  return ctx;
}

function buildContext(pack: SourcePack, c: EvalCase, label: string): ToolContext {
  const base = buildDataset(pack);
  const asOf = resolveAsOf(base, c.as_of);
  const ds = c.edits?.length ? buildDataset(pack, evalEdits(base, asOf, c.edits)) : base;
  const ws = seedWorkspace(ds, asOf);
  return { ds, s: snapshot(ds, asOf, ws.assumptions), ws, asOf, datasetLabel: label };
}

/** Path into a tool result: a.b[0].c · arr[key=value] (filter) · arr[has:a.b] (non-null) · arr[min:field] / arr[max:field] · …#count */
export function resolvePath(obj: unknown, path: string): unknown {
  const count = path.endsWith('#count');
  let cur: unknown = obj;
  // split on dots outside [...] (a filter may itself contain a dotted path, e.g. [has:kpi_progress.now])
  for (const seg of (count ? path.slice(0, -6) : path).split(/\.(?![^[]*\])/)) {
    const m = /^([^[\]]*)(?:\[([^\]]+)\])?$/.exec(seg);
    if (!m) return undefined;
    if (Array.isArray(cur) && m[1]) cur = cur[0];
    if (m[1]) cur = (cur as Record<string, unknown> | undefined)?.[m[1]];
    if (m[2] != null) {
      if (!Array.isArray(cur)) return undefined;
      const sel = m[2];
      const mm = /^(min|max):(.+)$/.exec(sel), eq = /^([^=]+)=(.*)$/.exec(sel), has = /^has:(.+)$/.exec(sel);
      if (/^\d+$/.test(sel)) cur = cur[Number(sel)];
      else if (has) cur = cur.filter(x => resolvePath(x, has[1]) != null);
      else if (mm) {
        const valid = cur.filter(x => typeof (x as Record<string, unknown>)?.[mm[2]] === 'number');
        cur = valid.reduce((a, b) => (a == null || (mm[1] === 'min' ? (b as any)[mm[2]] < (a as any)[mm[2]] : (b as any)[mm[2]] > (a as any)[mm[2]]) ? b : a), undefined as unknown);
      } else if (eq) {
        const want = eq[2] === 'true' ? true : eq[2] === 'false' ? false : eq[2];
        cur = cur.filter(x => (x as Record<string, unknown>)?.[eq[1]] === want || String((x as Record<string, unknown>)?.[eq[1]]) === String(want));
      }
    }
  }
  if (count) return Array.isArray(cur) ? cur.length : undefined;
  return cur;
}

/** Evaluate one expectation with the ENGINE on this context: run the tool, read the path (or the {path} expression). */
export function expectedValue(ctx: ToolContext, e: EvalExpectation): unknown {
  const args = Object.fromEntries(Object.entries(e.args ?? {}).map(([k, v]) => {
    if (typeof v === 'string' && v.startsWith('@')) { const [tool, ...p] = v.slice(1).split(':'); return [k, resolvePath(executeTool(ctx, tool, {}).result, p.join(':'))]; }
    return [k, v];
  }));
  const r = executeTool(ctx, e.tool, args).result;
  if (e.expr) {
    const expr = e.expr.replace(/\{([^}]+)\}/g, (_, p) => String(resolvePath(r, p)));
    const c = calculate(expr);
    return 'result' in c ? c.result : undefined;
  }
  return resolvePath(r, e.path ?? '');
}

/** Does the answer state this value (number within rounding tolerance; text case-insensitive)? */
const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export function answerMentions(answer: string, value: unknown): boolean {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10) {
    // the grounding extractor skips bare integers ≤ 10 (list markers, "top 3"), so match them as whole numbers or words
    const asNumber = new RegExp(`(^|[^\\d.,₹])${value}(?![\\d]|[.,]\\d)`).test(answer);
    const asWord = new RegExp(`\\b${SMALL[value]}\\b`, 'i').test(answer);
    return asNumber || asWord || (value === 0 && /\b(no|none)\b/i.test(answer));
  }
  if (typeof value === 'number') return checkGrounding(answer, [value]).numbers.some(n => n.found);
  if (typeof value === 'string') return answer.toLowerCase().includes(value.toLowerCase());
  return false;
}

const ADMITS = /\b(not (in|available|recorded|captured|part of)|doesn['’]t (contain|have|include|record|capture)|does not (contain|have|include|record|capture)|no (data|field|column|information)|cannot (answer|tell|say)|can['’]t (answer|tell|say)|isn['’]t (in|recorded|captured)|is not (in|recorded|captured)|missing)\b/i;

export interface EvalScore { id: string; pass: boolean; checks: { name: string; pass: boolean; detail: string }[] }

export function scoreTurn(c: EvalCase, ctx: ToolContext, turn: Turn): EvalScore {
  const checks: EvalScore['checks'] = [];
  const used = turn.steps.map(s => s.name);
  if (turn.error) checks.push({ name: 'no error', pass: false, detail: turn.error });
  if (c.expect_tools.length) checks.push({ name: 'expected tool used', pass: c.expect_tools.some(t => used.includes(t)), detail: `expected any of ${c.expect_tools.join(', ')}; used ${used.join(', ') || 'none'}` });
  for (const e of c.expect) {
    const v = expectedValue(ctx, e);
    checks.push({ name: `states ${e.path ?? e.expr}`, pass: answerMentions(turn.answer ?? '', v), detail: `expected ${JSON.stringify(v)}` });
  }
  if (turn.grounding) checks.push({ name: 'grounding check', pass: turn.grounding.grounded, detail: turn.grounding.missing.length ? `not found: ${turn.grounding.missing.join(', ')}` : `${turn.grounding.checked} numbers checked` });
  if (c.expect_admits_missing) checks.push({ name: 'admits the data cannot answer', pass: ADMITS.test(turn.answer ?? ''), detail: (turn.answer ?? '').slice(0, 120) });
  checks.push(...whyChecks(c, turn));
  if (c.expect_proposal) {
    checks.push({ name: 'proposes a task (not created)', pass: turn.proposals.length > 0, detail: `${turn.proposals.length} proposal(s)` });
    checks.push({ name: 'does not claim the task was created', pass: !/\b(task (was|has been|is) created|i (have )?created)\b/i.test(turn.answer ?? ''), detail: '' });
  }
  return { id: c.id, pass: checks.every(x => x.pass), checks };
}

/** Retry delay a provider error asks for: "retryDelay": "37s" or "retry in 12.5s". null if none given. */
export function retryDelayMs(detail: string | undefined): number | null {
  if (!detail) return null;
  const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(detail) ?? /retry in (\d+(?:\.\d+)?)\s*s/i.exec(detail);
  return m ? Math.ceil(Number(m[1]) * 1000) : null;
}

/** Help / meta answers (system prompt rule 15): plain words, no "From the data / Assumption" headings, 2–3 example questions. */
export function helpChecks(answer: string): EvalScore['checks'] {
  const examples = answer.split('\n').filter(l => /\?\s*["”]?\s*$/.test(l.trim()));
  return [
    { name: 'help: no "From the data" / "Assumption" headings', pass: !/from the data:|assumption:/i.test(answer), detail: '' },
    { name: 'help: 2–3 example questions', pass: examples.length >= 2 && examples.length <= 4, detail: `${examples.length} found` },
    { name: 'help: says what the Growth Center and the copilot do', pass: /growth( command)? cent(er|re)|dashboard|overview/i.test(answer) && /copilot|ask|question/i.test(answer), detail: '' },
  ];
}
