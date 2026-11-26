import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildDataset, istDate, type Dataset, type Edit, type SourcePack } from '../engine/data';
import { snapshot, type Snapshot } from '../engine/metrics';
import type { ImportResult } from '../engine/importXlsx';
import type { Workspace } from '../engine/workspace';
import { emptyDoc, ensureWorkspace, ORIGINAL_KEY, updateSettings, updateWorkspace, type AppDoc } from './appDoc';
import { deleteUpload, fileKey, getUpload, putUpload } from './datasetDb';
import { makeSaver, type Saver } from './saver';
import { localStore, pickStore, type DocStore, type SaveState } from './storage';

export interface ActiveDataset { key: string; kind: 'original' | 'upload'; fileName?: string; uploadedAt?: string; pack: SourcePack }
export interface PendingUpload { fileName: string; bytes: ArrayBuffer; result: ImportResult }

export interface AppState {
  active: ActiveDataset; doc: AppDoc; ws: Workspace; ds: Dataset; s: Snapshot;
  asOf: string; range: { min: string; max: string }; me: string;
  save: { state: SaveState; label: string; error?: string };
}

const dateRange = (ds: Dataset) => {
  const min = istDate(ds.event.history_start), max = istDate(ds.event.history_end);
  return { min, max: max >= min ? max : min };
};
const clamp = (d: string | undefined, r: { min: string; max: string }) => (!d ? r.max : d < r.min ? r.min : d > r.max ? r.max : d);

async function fetchOriginal(): Promise<SourcePack> {
  const res = await fetch('/data/source.json');
  if (!res.ok) throw new Error(`Could not load the original dataset (${res.status}).`);
  return res.json();
}

export function useApp() {
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [fatal, setFatal] = useState<string | null>(null);
  const [active, setActive] = useState<ActiveDataset | null>(null);
  const [doc, setDoc] = useState<AppDoc | null>(null);
  const [save, setSave] = useState<AppState['save']>({ state: 'idle', label: '' });
  const store = useRef<DocStore | null>(null);
  const original = useRef<SourcePack | null>(null);
  const loaded = useRef(false);

  // ---- initial load: store → document → active dataset
  useEffect(() => {
    (async () => {
      try {
        let st: DocStore;
        try { st = await pickStore(import.meta.env); } catch { st = localStore(); }
        let d: AppDoc | null = null;
        try { d = await st.load(); }
        catch (e) {
          setSave({ state: 'error', label: 'Save failed — kept in this browser', error: String((e as Error).message) });
          st = localStore(); d = await st.load();
        }
        store.current = st;
        let up = null;
        try { up = await getUpload(); } catch { up = null; }
        const pack = up?.pack ?? (original.current = await fetchOriginal());
        const act: ActiveDataset = up ? { key: up.key, kind: 'upload', fileName: up.fileName, uploadedAt: up.uploadedAt, pack } : { key: ORIGINAL_KEY, kind: 'original', pack };
        const ds0 = buildDataset(pack);
        const asOf0 = clamp(d?.settings.asOf[act.key], dateRange(ds0));
        setDoc(ensureWorkspace(d ?? emptyDoc(), act.key, ds0, asOf0));
        setActive(act);
        setSave(s => (s.state === 'error' ? s : { state: st.kind === 'local' ? 'local' : 'saved', label: st.label }));
        setPhase('ready');
      } catch (e) {
        setFatal(String((e as Error).message ?? e)); setPhase('error');
      }
    })();
  }, []);

  // ---- autosave the ONE document (immediately for localStorage, debounced for Supabase; flushed on page hide)
  const saver = useRef<Saver | null>(null);
  useEffect(() => {
    if (!doc || !store.current) return;
    if (!saver.current) saver.current = makeSaver(store.current, setSave);
    if (!loaded.current) { loaded.current = true; store.current.save(doc).catch(() => {}); return; }
    saver.current.schedule(doc);
  }, [doc]);
  useEffect(() => {
    const flush = () => saver.current?.flush();
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    addEventListener('pagehide', flush); addEventListener('beforeunload', flush); document.addEventListener('visibilitychange', onHide);
    return () => { removeEventListener('pagehide', flush); removeEventListener('beforeunload', flush); document.removeEventListener('visibilitychange', onHide); };
  }, []);

  const ws = active && doc ? doc.workspaces[active.key] : null;
  const ds = useMemo(() => (active && ws ? buildDataset(active.pack, ws.edits) : null), [active, ws?.edits]); // eslint-disable-line
  const range = useMemo(() => (ds ? dateRange(ds) : { min: '', max: '' }), [ds]);
  const asOf = active && doc ? clamp(doc.settings.asOf[active.key], range) : '';
  const s = useMemo(() => (ds && asOf && ws ? snapshot(ds, asOf, ws.assumptions) : null), [ds, asOf, ws?.assumptions]); // eslint-disable-line

  // ---- actions
  const mutateWs = useCallback((fn: (w: Workspace) => Workspace) => {
    setDoc(d => (d && active ? updateWorkspace(d, active.key, fn) : d));
  }, [active]);
  const setAsOf = useCallback((date: string) => {
    setDoc(d => (d && active ? updateSettings(d, st => ({ ...st, asOf: { ...st.asOf, [active.key]: date } })) : d));
  }, [active]);
  const setMe = useCallback((me: string) => setDoc(d => (d ? updateSettings(d, st => ({ ...st, me })) : d)), []);
  const log = (w: Workspace, by: 'user' | 'ai', text: string): Workspace => ({ ...w, activity: [...w.activity, { at: new Date().toISOString(), by, text }] });
  const applyEdit = useCallback((e: Edit) => mutateWs(w => log({ ...w, edits: [...w.edits, e] }, e.by === 'ai' ? 'ai' : 'user', `Data edit: ${e.summary ?? e.table}`)), [mutateWs]);
  const undoEdit = useCallback((id: string) => mutateWs(w => {
    const e = w.edits.find(x => x.id === id);
    return log({ ...w, edits: w.edits.filter(x => x.id !== id) }, 'user', `Undid: ${e?.summary ?? id}`);
  }), [mutateWs]);
  const resetEdits = useCallback(() => mutateWs(w => log({ ...w, edits: [] }, 'user', `Reset all data edits (${w.edits.length}).`)), [mutateWs]);

  /** Parse + validate a file. Nothing changes until acceptUpload(). */
  const readUpload = useCallback(async (file: File): Promise<PendingUpload> => {
    const bytes = await file.arrayBuffer();
    const { importAttendeeXlsx } = await import('../engine/importXlsx'); // the parser is only downloaded when needed
    return { fileName: file.name, bytes, result: importAttendeeXlsx(bytes.slice(0)) };
  }, []);

  const acceptUpload = useCallback(async (p: PendingUpload) => {
    if (!p.result.ok) return;
    const key = await fileKey(p.bytes);
    const uploadedAt = new Date().toISOString();
    await putUpload({ key, fileName: p.fileName, uploadedAt, pack: p.result.pack });
    const ds0 = buildDataset(p.result.pack);
    setDoc(d => (d ? ensureWorkspace(d, key, ds0, dateRange(ds0).max) : d));
    setActive({ key, kind: 'upload', fileName: p.fileName, uploadedAt, pack: p.result.pack });
  }, []);

  const resetToOriginal = useCallback(async () => {
    await deleteUpload().catch(() => {});
    const pack = original.current ?? (original.current = await fetchOriginal());
    const ds0 = buildDataset(pack);
    setDoc(d => (d ? ensureWorkspace(d, ORIGINAL_KEY, ds0, dateRange(ds0).max) : d));
    setActive({ key: ORIGINAL_KEY, kind: 'original', pack });
  }, []);

  const state: AppState | null = active && doc && ws && ds && s ? { active, doc, ws, ds, s, asOf, range, me: doc.settings.me, save } : null;
  return { phase, fatal, state, actions: { mutateWs, setAsOf, setMe, applyEdit, undoEdit, resetEdits, readUpload, acceptUpload, resetToOriginal } };
}

export type Actions = ReturnType<typeof useApp>['actions'];
