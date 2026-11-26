// Protect the free AI quota: a per-browser question limit and an answer cache. Both live in this browser
// (localStorage); they are conveniences, not security — the server-side quota is the hard limit.

import type { GContent, Turn } from './loop';

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
const memory = new Map<string, string>();
/** localStorage when available, otherwise an in-memory map (private mode, tests). */
export const browserKV = (): KV => {
  try { if (typeof localStorage !== 'undefined') { localStorage.getItem('x'); return localStorage; } } catch { /* blocked */ }
  return { getItem: k => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: k => void memory.delete(k) };
};
const read = <T,>(kv: KV, k: string, d: T): T => { try { const v = kv.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (kv: KV, k: string, v: unknown) => { try { kv.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } };

// ---- rate limit
export const RATE_LIMIT = { max: 6, windowMs: 10 * 60_000 };
const RATE_KEY = 'growth-center:copilot-asks';

/** May this browser ask the model now? If not, how many seconds until it may. */
export function rateCheck(kv: KV, now = Date.now(), limit = RATE_LIMIT): { ok: true } | { ok: false; waitS: number } {
  const recent = read<number[]>(kv, RATE_KEY, []).filter(t => now - t < limit.windowMs);
  if (recent.length < limit.max) return { ok: true };
  return { ok: false, waitS: Math.max(1, Math.ceil((recent[0] + limit.windowMs - now) / 1000)) };
}
export function rateRecord(kv: KV, now = Date.now(), limit = RATE_LIMIT): void {
  write(kv, RATE_KEY, [...read<number[]>(kv, RATE_KEY, []).filter(t => now - t < limit.windowMs), now]);
}
export const rateMessage = (waitS: number, limit = RATE_LIMIT) =>
  `To save the free AI quota for everyone, wait ${waitS} s before the next question (limit: ${limit.max} questions per ${Math.round(limit.windowMs / 60000)} minutes in this browser). The dashboard screens answer most questions without the AI.`;

// ---- answer cache
const CACHE_KEY = 'growth-center:copilot-cache';
const CACHE_MAX = 40;
interface Entry { at: number; dataset: string; turn: Turn }

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
export const normalizeQuestion = (q: string) => q.toLowerCase().replace(/[?!.\s]+$/g, '').replace(/\s+/g, ' ').trim();

/** A follow-up ("What should its owner do?", "And by campaign?") means something different after a different answer. */
export const isFollowUp = (q: string) => /\b(its|it|their|them|they|that|those|this|these|he|she|his|her)\b|^\s*(and|also|what about|how about|same)\b/i.test(q);

/** Same question + same dataset version + same data edits + same as-of date + same assumptions
 * (+ the previous answer, for follow-up questions only). */
export function cacheKey(p: { question: string; dataset: string; edits: { id: string }[]; asOf: string; assumptions: unknown; previous?: Pick<Turn, 'question' | 'answer'> | null }): string {
  const ctx = isFollowUp(p.question) && p.previous ? [p.previous.question, p.previous.answer] : null;
  return hash(JSON.stringify([normalizeQuestion(p.question), p.dataset, p.edits.map(e => e.id), p.asOf, p.assumptions, ctx]));
}
export function cacheGet(kv: KV, key: string): Turn | null { return read<Record<string, Entry>>(kv, CACHE_KEY, {})[key]?.turn ?? null; }
/** Only clean, complete answers are cached (no errors, no task proposals — those need a fresh decision). */
export function cachePut(kv: KV, key: string, dataset: string, turn: Turn, now = Date.now()): void {
  if (!turn.answer || turn.error || turn.proposals.length || turn.cached) return;
  const all = read<Record<string, Entry>>(kv, CACHE_KEY, {});
  all[key] = { at: now, dataset, turn };
  const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, CACHE_MAX);
  write(kv, CACHE_KEY, Object.fromEntries(keep));
}
/** Data changed for this dataset: drop its cached answers. */
export function cacheClear(kv: KV, dataset?: string): void {
  if (!dataset) { kv.removeItem(CACHE_KEY); return; }
  const all = read<Record<string, Entry>>(kv, CACHE_KEY, {});
  write(kv, CACHE_KEY, Object.fromEntries(Object.entries(all).filter(([, e]) => e.dataset !== dataset)));
}
/** A cached answer becomes a new turn (marked cached) and extends the history with plain text. */
export function fromCache(turn: Turn, history: GContent[], id: string, now = new Date().toISOString()): { turn: Turn; history: GContent[] } {
  const t: Turn = { ...turn, id, at: now, cached: true, rounds: 0, models: [] };
  return { turn: t, history: [...history, { role: 'user', parts: [{ text: turn.question }] }, { role: 'model', parts: [{ text: turn.answer ?? '' }] }] };
}
