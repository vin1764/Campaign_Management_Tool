// The ONE JSON document that holds everything the team saves: a workspace per dataset (tasks, campaign metadata,
// data edits, assumptions, activity) plus UI settings. Datasets themselves are NOT in here — the original ships
// with the app and an uploaded one lives in this browser's IndexedDB.

import type { Dataset } from '../engine/data';
import { normalizeWorkspace, seedTasks, seedWorkspace, WORKSPACE_VERSION, type Workspace } from '../engine/workspace';

export const ORIGINAL_KEY = 'original';

export interface AppDoc {
  kind: 'risa-growth-center';
  version: 1;
  updated_at: string;
  /** keyed by dataset key: 'original' or 'upload:<sha256 prefix of the file>' */
  workspaces: Record<string, Workspace>;
  settings: {
    /** who is using the app (edit log "who", "My tasks") */
    me: string;
    /** last as-of date chosen, per dataset */
    asOf: Record<string, string>;
  };
}

export const DEFAULT_ME = 'Growth lead';

export function emptyDoc(): AppDoc {
  return { kind: 'risa-growth-center', version: 1, updated_at: new Date(0).toISOString(), workspaces: {}, settings: { me: DEFAULT_ME, asOf: {} } };
}

/** Accept a document from storage only if it has the expected shape; normalise older workspaces. */
export function parseDoc(x: unknown): AppDoc | null {
  if (!x || typeof x !== 'object') return null;
  const d = x as Partial<AppDoc>;
  if (d.kind !== 'risa-growth-center' || d.version !== 1 || typeof d.workspaces !== 'object' || !d.workspaces) return null;
  const workspaces: Record<string, Workspace> = {};
  for (const [k, w] of Object.entries(d.workspaces)) if (w && Array.isArray((w as Workspace).tasks) && Array.isArray((w as Workspace).edits)) workspaces[k] = normalizeWorkspace(w as Workspace);
  return {
    kind: 'risa-growth-center', version: 1, updated_at: String(d.updated_at ?? new Date(0).toISOString()), workspaces,
    settings: { me: String(d.settings?.me || DEFAULT_ME), asOf: { ...(d.settings?.asOf ?? {}) } },
  };
}

/** The workspace for a dataset, created (with Sample tasks derived from that dataset) the first time it is used. */
export function ensureWorkspace(doc: AppDoc, key: string, ds: Dataset, asOf: string): AppDoc {
  const w = doc.workspaces[key];
  if (w && (w.version ?? 0) < WORKSPACE_VERSION) {
    // upgrade: replace Sample tasks nobody has touched (still todo) with ones planned before the event; keep everything else
    const keep = w.tasks.filter(t => !(t.created_by === 'seed' && t.status === 'todo'));
    return { ...doc, workspaces: { ...doc.workspaces, [key]: { ...w, version: WORKSPACE_VERSION, tasks: [...keep, ...seedTasks(ds, asOf, w.assumptions)] } } };
  }
  if (w) return doc;
  return { ...doc, workspaces: { ...doc.workspaces, [key]: seedWorkspace(ds, asOf) } };
}

export function updateWorkspace(doc: AppDoc, key: string, fn: (w: Workspace) => Workspace): AppDoc {
  const w = doc.workspaces[key];
  if (!w) return doc;
  return { ...doc, updated_at: new Date().toISOString(), workspaces: { ...doc.workspaces, [key]: fn(w) } };
}

export function updateSettings(doc: AppDoc, fn: (s: AppDoc['settings']) => AppDoc['settings']): AppDoc {
  return { ...doc, updated_at: new Date().toISOString(), settings: fn(doc.settings) };
}
