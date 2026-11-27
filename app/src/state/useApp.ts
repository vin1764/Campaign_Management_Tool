import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildDataset, istDate, type Dataset, type Edit, type SourcePack } from '../engine/data';
import { snapshot, type Snapshot } from '../engine/metrics';
import type { ImportResult } from '../engine/importXlsx';
import { seedWorkspace, type Workspace } from '../engine/workspace';
import { isFinished, referenceRates, type ReferenceRates } from '../engine/pace';
import { PLAN_DEFAULT, type PlanConfig } from '../engine/plan';
import type { PlanCtx } from '../engine/taskKpi';
import { forgetConversation } from '../copilot/session';
import { browserKV } from '../copilot/guard';
import { emptyDoc, ensureWorkspace, ORIGINAL_KEY, updateSettings, updateWorkspace, type AppDoc } from './appDoc';
import { deleteUpload, fileKey, getUpload, putUpload } from './datasetDb';
import { makeSaver, type Saver } from './saver';
import { initialWriteNeeded, openStore, SHARED_DOWN_LABEL, type DocStore, type SaveState } from './storage';

export interface ActiveDataset { key: string; kind: 'original' | 'upload'; fileName?: string; uploadedAt?: string; pack: SourcePack }
export interface PendingUpload { fileName: string; bytes: ArrayBuffer; result: ImportResult }

export interface AppState {
  active: ActiveDataset; doc: AppDoc; ws: Workspace; ds: Dataset; s: Snapshot;
  asOf: string; range: { min: string; max: string }; me: string;
  save: { state: SaveState; label: string; error?: string };
  /** true when saving to the shared (Supabase) workspace */
  shared: boolean;
  /** increments on Reset to original */
  resets: number;
  /** PLAN (Part 1): the workspace's edited plan, else src/config/plan-2026.json */
  plan: PlanConfig;
  /** the finished edition the pace and forecast lean on: the active data if it has finished, else the original 2025 data */
  ref: ReferenceRates | null;
  /** plan + reference + owners' entries, for bet-indicator KPIs */
  pc: PlanCtx;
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
  const [shared, setShared] = useState(false);
  const [resets, setResets] = useState(0); // bumps after a reset so the copilot panel reloads its (cleared) conversation
  const store = useRef<DocStore | null>(null);
  const original = useRef<SourcePack | null>(null);
  const loaded = useRef(false);
  const storedRaw = useRef<unknown>(null); // the stored document as loaded: opening the app writes only if it changes it

  // ---- initial load: store → document → active dataset
  useEffect(() => {
    (async () => {
      try {
        // Supabase if configured and healthy (5 s timeout); otherwise this browser's copy, never blocking
        const { store: st, doc: d, notice } = await openStore(import.meta.env);
        if (notice) setSave({ state: 'local', label: notice.label, error: notice.error });
        store.current = st;
        storedRaw.current = st.raw?.() ?? null;
        setShared(st.kind === 'supabase');
        let up = null;
        try { up = await getUpload(); } catch { up = null; }
        const pack = up?.pack ?? (original.current = await fetchOriginal());
        const act: ActiveDataset = up ? { key: up.key, kind: 'upload', fileName: up.fileName, uploadedAt: up.uploadedAt, pack } : { key: ORIGINAL_KEY, kind: 'original', pack };
        const ds0 = buildDataset(pack);
        const asOf0 = clamp(d?.settings.asOf[act.key], dateRange(ds0));
        setDoc(ensureWorkspace(d ?? emptyDoc(), act.key, ds0, asOf0));
        setActive(act);
        setSave(s => (s.error ? s : { state: st.kind === 'local' ? 'local' : 'saved', label: st.label }));
        setPhase('ready');
      } catch (e) {
        setFatal(String((e as Error).message ?? e)); setPhase('error');
      }
    })();
  }, []);

  // ---- autosave the ONE document (immediately for localStorage, debounced for Supabase; flushed on page hide)
  const saver = useRef<Saver | null>(null);
  const adopted = useRef<AppDoc | null>(null); // a document that came FROM the shared store: don't save it straight back
  const docRef = useRef<AppDoc | null>(null);
  useEffect(() => { docRef.current = doc; }, [doc]);
  const adopt = useCallback((d: AppDoc) => { adopted.current = d; setDoc(d); }, []);
  useEffect(() => {
    if (!doc || !store.current) return;
    if (!saver.current) saver.current = makeSaver(store.current, setSave, 400, undefined, adopt);
    // first render after load: write only for a new workspace or a migration that really changes the stored row
    if (!loaded.current) { loaded.current = true; if (initialWriteNeeded(storedRaw.current, doc)) saver.current.schedule(doc); return; }
    if (doc === adopted.current) return;
    saver.current.schedule(doc);
  }, [doc, adopt]);
  // a second person's changes appear without a reload: refetch on window focus and every 20 s
  useEffect(() => {
    let busy = false;
    const pull = async () => {
      const st = store.current, cur = docRef.current;
      if (busy || !st?.refresh || !cur || saver.current?.pending() || document.visibilityState === 'hidden') return;
      busy = true;
      try { const merged = await st.refresh(cur); if (merged) adopt(merged); }
      catch (e) { setSave({ state: 'error', label: SHARED_DOWN_LABEL, error: String((e as Error).message ?? e) }); }
      finally { busy = false; }
    };
    const t = setInterval(pull, 20_000);
    addEventListener('focus', pull);
    return () => { clearInterval(t); removeEventListener('focus', pull); };
  }, [adopt]);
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
  // reference edition for the plan's pace: the active data once it has finished, else the original (fetched once)
  const [origPack, setOrigPack] = useState<SourcePack | null>(null);
  const activeFinished = useMemo(() => (ds ? isFinished(ds) : false), [ds]);
  useEffect(() => {
    if (!ds || activeFinished || origPack) return;
    (async () => { try { setOrigPack(original.current ?? (original.current = await fetchOriginal())); } catch { /* pace shows "no reference" */ } })();
  }, [ds, activeFinished, origPack]);
  const ref = useMemo(() => (!ds ? null : activeFinished ? referenceRates(ds, ws?.assumptions) : origPack ? referenceRates(buildDataset(origPack)) : null), [ds, activeFinished, origPack, ws?.assumptions]); // eslint-disable-line
  const plan = ws?.plan ?? PLAN_DEFAULT;
  const pc = useMemo<PlanCtx>(() => ({ plan, ref, entries: ws?.betEntries ?? [] }), [plan, ref, ws?.betEntries]);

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

  /** Back to the original dataset AND a fresh original workspace (no data edits, Sample tasks, default settings).
   * With Supabase this is the shared workspace, so the button asks first and says it affects everyone. */
  const resetToOriginal = useCallback(async () => {
    await deleteUpload().catch(() => {});
    const pack = original.current ?? (original.current = await fetchOriginal());
    const ds0 = buildDataset(pack);
    const fresh = seedWorkspace(ds0, dateRange(ds0).max);
    setDoc(d => (d ? { ...d, updated_at: new Date().toISOString(), workspaces: { ...d.workspaces, [ORIGINAL_KEY]: { ...fresh, activity: [...fresh.activity, { at: new Date().toISOString(), by: 'user', text: `Workspace reset to the original by ${d.settings.me}.` }] } }, settings: { ...d.settings, asOf: { ...d.settings.asOf, [ORIGINAL_KEY]: dateRange(ds0).max } } } : d));
    setActive({ key: ORIGINAL_KEY, kind: 'original', pack });
    forgetConversation(browserKV(), ORIGINAL_KEY);
    setResets(n => n + 1);
  }, []);

  const state: AppState | null = active && doc && ws && ds && s ? { active, doc, ws, ds, s, asOf, range, me: doc.settings.me, save, shared, resets, plan, ref, pc } : null;
  return { phase, fatal, state, actions: { mutateWs, setAsOf, setMe, applyEdit, undoEdit, resetEdits, readUpload, acceptUpload, resetToOriginal } };
}

export type Actions = ReturnType<typeof useApp>['actions'];
