// Where the AppDoc is saved. Supabase (one row, one JSON document) when VITE_SUPABASE_URL and
// VITE_SUPABASE_ANON_KEY are set; otherwise this browser's localStorage. The app works fully without keys.

import { parseDoc, type AppDoc } from './appDoc';

export type SaveState = 'idle' | 'saving' | 'saved' | 'local' | 'error';

export interface DocStore {
  kind: 'supabase' | 'local';
  /** human label for the status pill */
  label: string;
  load(): Promise<AppDoc | null>;
  save(doc: AppDoc): Promise<void>;
}

export const LOCAL_KEY = 'risa-growth-center:doc:v1';
export const SUPABASE_TABLE = 'growth_workspace';

/** Minimal Storage interface so tests can pass an in-memory one. */
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export function localStore(kv: KV = globalThis.localStorage, key = LOCAL_KEY): DocStore {
  return {
    kind: 'local', label: 'Offline (this browser only)',
    async load() {
      const raw = kv.getItem(key);
      if (!raw) return null;
      try { return parseDoc(JSON.parse(raw)); } catch { return null; }
    },
    async save(doc) { kv.setItem(key, JSON.stringify(doc)); },
  };
}

export async function supabaseStore(url: string, anonKey: string, workspaceId: string): Promise<DocStore> {
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(url, anonKey, { auth: { persistSession: false } });
  return {
    kind: 'supabase', label: 'Saved to Supabase',
    async load() {
      const { data, error } = await db.from(SUPABASE_TABLE).select('doc').eq('id', workspaceId).maybeSingle();
      if (error) throw new Error(`Supabase load failed: ${error.message}`);
      return data ? parseDoc(data.doc) : null;
    },
    async save(doc) {
      const { error } = await db.from(SUPABASE_TABLE).upsert({ id: workspaceId, doc, updated_at: new Date().toISOString() });
      if (error) throw new Error(`Supabase save failed: ${error.message}`);
    },
  };
}

export interface StoreEnv { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string; VITE_WORKSPACE_ID?: string }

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
  if (url && key) return supabaseStore(url, key, env.VITE_WORKSPACE_ID?.trim() || 'default');
  return localStore();
}
