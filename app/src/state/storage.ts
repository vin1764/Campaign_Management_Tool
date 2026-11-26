// Where the AppDoc is saved. Supabase (one row, one JSON document) when VITE_SUPABASE_URL and
// VITE_SUPABASE_ANON_KEY are set; otherwise this browser's localStorage. The app works fully without keys.

import { parseDoc, type AppDoc } from './appDoc';
import { mergeDoc } from './merge';

export type SaveState = 'idle' | 'saving' | 'saved' | 'local' | 'error';

export interface DocStore {
  kind: 'supabase' | 'local';
  /** human label for the status pill */
  label: string;
  load(): Promise<AppDoc | null>;
  /** Saves; a shared store may return the document it actually wrote (merged with someone else's newer save). */
  save(doc: AppDoc): Promise<AppDoc | void>;
  /** Shared stores: fetch a newer remote version, merged with `local`; null when nothing changed. */
  refresh?(local: AppDoc): Promise<AppDoc | null>;
  /** the document exactly as stored when last loaded (before migrations), to tell whether opening the app changed it */
  raw?(): unknown;
}

/** JSON with sorted keys (key order never counts as a change). */
export function canonical(x: unknown): string {
  const norm = (v: unknown): unknown => (Array.isArray(v) ? v.map(norm) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().map(k => [k, norm((v as Record<string, unknown>)[k])])) : v);
  return JSON.stringify(norm(JSON.parse(JSON.stringify(x ?? null))));
}

/** Opening the app writes ONLY when the document it would show differs from what is stored: a brand-new workspace,
 * or a one-time migration that really changes the row. Otherwise nothing is written (no "Saving…" on open). */
export const initialWriteNeeded = (stored: unknown, doc: AppDoc): boolean => stored == null || canonical(stored) !== canonical(doc);

export const OFFLINE_LABEL = 'Offline (this browser only)';
export const SHARED_DOWN_LABEL = 'Offline (this browser only) — shared save unavailable';
export const SUPABASE_TIMEOUT_MS = 5000;

export const LOCAL_KEY = 'risa-growth-center:doc:v1';
export const SUPABASE_TABLE = 'growth_workspace';

/** Minimal Storage interface so tests can pass an in-memory one. */
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export function localStore(kv: KV = globalThis.localStorage, key = LOCAL_KEY): DocStore {
  let last: unknown = null;
  return {
    kind: 'local', label: OFFLINE_LABEL,
    raw: () => last,
    async load() {
      const raw = kv.getItem(key);
      last = null;
      if (!raw) return null;
      try { last = JSON.parse(raw); return parseDoc(last); } catch { return null; }
    },
    async save(doc) { kv.setItem(key, JSON.stringify(doc)); },
  };
}

/** Reject after `ms` (a paused or slow Supabase project must never block the app). */
export function withTimeout<T>(p: PromiseLike<T>, ms: number, what: string, abort?: AbortController): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => { abort?.abort(); reject(new Error(`${what} timed out after ${Math.round(ms / 1000)} s`)); }, ms);
    Promise.resolve(p).then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

interface Row { doc: unknown; updated_at: string | null }

/** One row per workspace id holding the whole AppDoc. Before each save the row's updated_at is compared with the one
 * this tab last synced; if someone saved in between, the documents are merged item by item (state/merge.ts). */
export async function supabaseStore(url: string, anonKey: string, workspaceId: string, opts: { timeoutMs?: number } = {}): Promise<DocStore> {
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(url, anonKey, { auth: { persistSession: false } });
  const timeoutMs = opts.timeoutMs ?? SUPABASE_TIMEOUT_MS;
  let base: AppDoc | null = null;          // the document as last seen on the server by this tab
  let loadedRaw: unknown = null;           // the row's doc exactly as loaded (before migrations)
  let remoteAt: string | null = null;      // its updated_at
  const fetchRow = async (cols: string): Promise<Row | null> => {
    const ac = new AbortController();
    const q = db.from(SUPABASE_TABLE).select(cols).eq('id', workspaceId).abortSignal(ac.signal).maybeSingle();
    const { data, error } = await withTimeout(q, timeoutMs, 'Supabase', ac);
    if (error) throw new Error(`Supabase load failed: ${error.message}`);
    return (data as Row | null) ?? null;
  };
  const parseRow = (row: Row): AppDoc => {
    const d = parseDoc(row.doc);
    if (!d) throw new Error('Supabase row is malformed (not a Growth Center document) — not overwriting it');
    return d;
  };
  return {
    kind: 'supabase', label: 'Saved to Supabase',
    raw: () => loadedRaw,
    async load() {
      const row = await fetchRow('doc, updated_at');
      loadedRaw = row?.doc ?? null;
      if (!row) return null;
      base = parseRow(row); remoteAt = row.updated_at;
      return base;
    },
    async save(doc) {
      let out = doc;
      const head = await fetchRow('updated_at');
      if (head && head.updated_at !== remoteAt) {
        const row = await fetchRow('doc, updated_at');
        if (row) out = mergeDoc(base, doc, parseRow(row));
      }
      const at = new Date().toISOString();
      const ac = new AbortController();
      const { error } = await withTimeout(db.from(SUPABASE_TABLE).upsert({ id: workspaceId, doc: out, updated_at: at }).abortSignal(ac.signal), timeoutMs, 'Supabase', ac);
      if (error) throw new Error(`Supabase save failed: ${error.message}`);
      base = out; remoteAt = at;
      return out;
    },
    async refresh(local) {
      const head = await fetchRow('updated_at');
      if (!head || head.updated_at === remoteAt) return null;
      const row = await fetchRow('doc, updated_at');
      if (!row) return null;
      const remote = parseRow(row);
      const merged = mergeDoc(base, local, remote);
      base = remote; remoteAt = row.updated_at;
      return merged;
    },
  };
}

export interface StoreEnv { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string; VITE_WORKSPACE_ID?: string; timeoutMs?: number }

/** The project URL supabase-js expects (https://<ref>.supabase.co). Trims spaces and strips trailing "/" and a trailing
 * "/rest/v1": the newer Supabase dashboard shows the API URL with that suffix, and passing it on produced
 * …/rest/v1/rest/v1/growth_workspace → 404 on the live site. */
export function normalizeSupabaseUrl(raw: string | undefined): string {
  let url = (raw ?? '').trim();
  for (let prev = ''; prev !== url;) { prev = url; url = url.replace(/\/+$/, '').replace(/\/rest\/v1$/i, ''); }
  return url;
}

/** Supabase if both keys are present, otherwise localStorage. */
export async function pickStore(env: StoreEnv): Promise<DocStore> {
  const url = normalizeSupabaseUrl(env.VITE_SUPABASE_URL), key = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (url && key) return supabaseStore(url, key, env.VITE_WORKSPACE_ID?.trim() || 'default', { timeoutMs: env.timeoutMs });
  return localStore();
}

/** Open the store and load the document. Never blocks and never throws: if Supabase is unreachable, paused, slow,
 * returns an error or a malformed row, the app falls back to this browser's copy and says so. */
export async function openStore(env: StoreEnv, local: DocStore = localStore()): Promise<{ store: DocStore; doc: AppDoc | null; notice?: { label: string; error: string } }> {
  let shared: DocStore;
  const fallback = async (e: unknown) => ({ store: { ...local, label: SHARED_DOWN_LABEL }, doc: await local.load().catch(() => null), notice: { label: SHARED_DOWN_LABEL, error: String((e as Error)?.message ?? e) } });
  try { shared = await pickStore(env); } catch (e) { return fallback(e); }
  if (shared.kind === 'local') return { store: shared, doc: await shared.load().catch(() => null) };
  try { return { store: shared, doc: await shared.load() }; }
  catch (e) { return fallback(e); }
}
