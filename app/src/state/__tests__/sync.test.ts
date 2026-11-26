// Shared (Supabase) saving, hardened: fallback to this browser when Supabase is down / slow / wrong, and item-level
// merge when two people save. The real supabase-js client runs against a fake PostgREST behind a stubbed fetch
// (this container cannot reach supabase.co; no network is used).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDataset, type SourcePack } from '../../engine/data';
import { addTask } from '../../engine/workspace';
import { emptyDoc, ensureWorkspace, ORIGINAL_KEY, type AppDoc } from '../appDoc';
import { mergeById, mergeDoc } from '../merge';
import { makeSaver } from '../saver';
import { initialWriteNeeded, localStore, openStore, SHARED_DOWN_LABEL, supabaseStore, type KV } from '../storage';
import { resetMessage } from '../../ui/messages';
import { parseDoc } from '../appDoc';
import { forgetConversation, loadConversation, saveConversation, withTurn, EMPTY_CONVERSATION } from '../../copilot/session';

const src = JSON.parse(readFileSync(new URL('../../../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;
const ds = buildDataset(src);
const END = '2025-04-20';
const baseDoc = (): AppDoc => ensureWorkspace(emptyDoc(), ORIGINAL_KEY, ds, END);
const memKV = (): KV => { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) }; };
const ENV = { VITE_SUPABASE_URL: 'https://abcd1234.supabase.co/rest/v1/', VITE_SUPABASE_ANON_KEY: 'anon-test-key', timeoutMs: 60 };
const draft = (title: string) => ({ title, description: '', campaign_id: null, owner: 'Growth lead', due: null, status: 'todo' as const, priority: 'P1' as const, kpi: '', kpi_target: null });
const ws = (d: AppDoc) => d.workspaces[ORIGINAL_KEY];
const withWs = (d: AppDoc, fn: (w: AppDoc['workspaces'][string]) => AppDoc['workspaces'][string]): AppDoc => ({ ...d, updated_at: new Date().toISOString(), workspaces: { ...d.workspaces, [ORIGINAL_KEY]: fn(ws(d)) } });

/** A tiny PostgREST for one table: GET select, POST upsert. Holds rows by id. */
function fakeSupabase() {
  const rows = new Map<string, { id: string; doc: unknown; updated_at: string }>();
  let mode: 'ok' | 'network' | '5xx' | 'hang' = 'ok';
  const calls: string[] = [];
  const fetchFn = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    calls.push(`${method} ${url.pathname}`);
    if (mode === 'network') throw new TypeError('Failed to fetch');
    if (mode === 'hang') return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    if (mode === '5xx') return new Response(JSON.stringify({ message: 'Service Unavailable (project paused)' }), { status: 503, headers: { 'content-type': 'application/json' } });
    if (method === 'GET') {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '') ?? '';
      const cols = (url.searchParams.get('select') ?? '*').split(',').map(c => c.trim());
      const r = rows.get(id);
      const out = r ? [Object.fromEntries(cols.map(c => [c, (r as Record<string, unknown>)[c]]))] : [];
      return new Response(JSON.stringify(out), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (method === 'POST') {
      const body = JSON.parse(String(init?.body));
      for (const r of Array.isArray(body) ? body : [body]) rows.set(r.id, JSON.parse(JSON.stringify(r)));
      return new Response(null, { status: 201 });
    }
    return new Response('{}', { status: 400 });
  };
  return { rows, calls, fetchFn, set: (m: typeof mode) => { mode = m; } };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('loading falls back to this browser when Supabase cannot be used (never blocks, never overwrites)', () => {
  const local = () => { const kv = memKV(); const st = localStore(kv); return { kv, st }; };
  it.each([['network error', 'network'], ['5xx (paused project)', '5xx'], ['timeout (slow)', 'hang']] as const)('%s → local copy + "shared save unavailable"', async (_n, mode) => {
    const f = fakeSupabase(); f.set(mode); vi.stubGlobal('fetch', f.fetchFn);
    const { st } = local(); const mine = baseDoc(); await st.save(mine);
    const t0 = Date.now();
    const r = await openStore(ENV, st);
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(r.store.kind).toBe('local');
    expect(r.store.label).toBe(SHARED_DOWN_LABEL);
    expect(r.notice?.label).toBe(SHARED_DOWN_LABEL);
    expect(r.doc?.workspaces[ORIGINAL_KEY].tasks.length).toBe(ws(mine).tasks.length);
  });
  it('malformed row → local copy, and the remote row is NOT overwritten', async () => {
    const f = fakeSupabase(); vi.stubGlobal('fetch', f.fetchFn);
    f.rows.set('default', { id: 'default', doc: { hello: 'not a growth center doc' }, updated_at: '2026-01-01T00:00:00Z' });
    const { st } = local();
    const r = await openStore(ENV, st);
    expect(r.store.kind).toBe('local');
    expect(r.notice?.error).toMatch(/malformed/);
    expect(f.calls.some(c => c.startsWith('POST'))).toBe(false);
    expect(f.rows.get('default')!.doc).toEqual({ hello: 'not a growth center doc' });
  });
  it('healthy Supabase → shared store with the remote document', async () => {
    const f = fakeSupabase(); vi.stubGlobal('fetch', f.fetchFn);
    const d = baseDoc(); f.rows.set('default', { id: 'default', doc: d, updated_at: '2026-01-01T00:00:00Z' });
    const r = await openStore(ENV, local().st);
    expect(r.store.kind).toBe('supabase');
    expect(r.notice).toBeUndefined();
    expect(ws(r.doc!).tasks.map(t => t.id)).toEqual(ws(d).tasks.map(t => t.id));
  });
});

describe('saving: a failed shared save keeps the change in this browser', () => {
  it('Supabase down mid-session → change saved locally, pill says shared save unavailable', async () => {
    const f = fakeSupabase(); vi.stubGlobal('fetch', f.fetchFn);
    f.rows.set('default', { id: 'default', doc: baseDoc(), updated_at: '2026-01-01T00:00:00Z' });
    const shared = await supabaseStore('https://abcd1234.supabase.co', 'k', 'default', { timeoutMs: 60 });
    const d = (await shared.load())!;
    f.set('5xx');
    const kv = memKV(); const backup = localStore(kv);
    const states: { state: string; label: string }[] = [];
    const saver = makeSaver(shared, s => states.push(s), 0, backup);
    const changed = withWs(d, w => addTask(w, draft('Made while Supabase was down'), { by: 'user' }));
    saver.schedule(changed);
    await vi.waitFor(() => expect(states.at(-1)?.label).toBe(SHARED_DOWN_LABEL));
    expect(ws((await backup.load())!).tasks.some(t => t.title === 'Made while Supabase was down')).toBe(true);
  });
});

describe('two tabs (two graders) editing at the same time', () => {
  async function twoTabs() {
    const f = fakeSupabase(); vi.stubGlobal('fetch', f.fetchFn);
    f.rows.set('default', { id: 'default', doc: baseDoc(), updated_at: '2026-01-01T00:00:00Z' });
    const A = await supabaseStore('https://abcd1234.supabase.co', 'k', 'default'), B = await supabaseStore('https://abcd1234.supabase.co', 'k', 'default');
    const a = (await A.load())!, b = (await B.load())!;
    return { f, A, B, a, b };
  }
  it('different tasks edited in each tab → both changes survive (no overwrite)', async () => {
    const { f, A, B, a, b } = await twoTabs();
    const [t1, t2] = ws(a).tasks;
    await A.save(withWs(a, w => ({ ...w, tasks: w.tasks.map(t => (t.id === t1.id ? { ...t, status: 'done' as const } : t)) })));
    const outB = (await B.save(withWs(b, w => ({ ...w, tasks: w.tasks.map(t => (t.id === t2.id ? { ...t, owner: 'Changed in tab B' } : t)) }))))!;
    const remote = f.rows.get('default')!.doc as AppDoc;
    for (const d of [outB, remote]) {
      expect(ws(d).tasks.find(t => t.id === t1.id)!.status).toBe('done');
      expect(ws(d).tasks.find(t => t.id === t2.id)!.owner).toBe('Changed in tab B');
    }
    // tab A sees B's change on refetch (window focus / poll)
    const seen = (await A.refresh!(withWs(a, w => ({ ...w, tasks: w.tasks.map(t => (t.id === t1.id ? { ...t, status: 'done' as const } : t)) }))))!;
    expect(ws(seen).tasks.find(t => t.id === t2.id)!.owner).toBe('Changed in tab B');
    expect(await A.refresh!(seen)).toBeNull(); // nothing new
  });
  it('new tasks and data edits from both tabs survive; a deletion is not resurrected', async () => {
    const { f, A, B, a, b } = await twoTabs();
    const gone = ws(a).tasks[0];
    await A.save(withWs(addTaskDoc(a, 'Task from A'), w => ({ ...w, tasks: w.tasks.filter(t => t.id !== gone.id) })));
    const edit = { id: 'E-b1', at: new Date().toISOString(), by: 'user', table: 'campaigns' as const, op: 'update' as const, key: 'C01', values: { campaign_name: 'Renamed in B' } };
    await B.save(withWs(addTaskDoc(b, 'Task from B'), w => ({ ...w, edits: [...w.edits, edit] })));
    const remote = ws(f.rows.get('default')!.doc as AppDoc);
    expect(remote.tasks.map(t => t.title)).toEqual(expect.arrayContaining(['Task from A', 'Task from B']));
    expect(remote.tasks.some(t => t.id === gone.id)).toBe(false);
    expect(remote.edits.map(e => e.id)).toContain('E-b1');
  });
  it('the same task changed in both tabs → the newest save wins for that task only', async () => {
    const { A, B, a, b } = await twoTabs();
    const t = ws(a).tasks[0];
    await A.save(withWs(a, w => ({ ...w, tasks: w.tasks.map(x => (x.id === t.id ? { ...x, status: 'doing' as const } : x)) })));
    const out = (await B.save(withWs(b, w => ({ ...w, tasks: w.tasks.map(x => (x.id === t.id ? { ...x, status: 'done' as const } : x)) }))))!;
    expect(ws(out).tasks.find(x => x.id === t.id)!.status).toBe('done');
  });
});

function addTaskDoc(d: AppDoc, title: string): AppDoc { return withWs(d, w => addTask(w, draft(title), { by: 'user' })); }

describe('merge rules', () => {
  it('mergeById: changed on one side wins; both changed → local; added kept; untouched deletion applied', () => {
    const base = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }];
    const local = [{ id: 'a', v: 2 }, { id: 'b', v: 1 }, { id: 'n1', v: 1 }];          // a changed, c deleted, n1 added
    const remote = [{ id: 'a', v: 3 }, { id: 'b', v: 5 }, { id: 'c', v: 1 }, { id: 'n2', v: 1 }]; // a and b changed, n2 added
    expect(mergeById(base, local, remote)).toEqual([{ id: 'a', v: 2 }, { id: 'b', v: 5 }, { id: 'n1', v: 1 }, { id: 'n2', v: 1 }]);
  });
  it('mergeDoc keeps this tab\'s settings and both sides\' workspaces', () => {
    const d = baseDoc();
    const remote = { ...d, workspaces: { ...d.workspaces, 'upload:abc': ws(d) } };
    const local = { ...d, settings: { ...d.settings, me: 'Tab A person' } };
    const m = mergeDoc(d, local, remote);
    expect(Object.keys(m.workspaces).sort()).toEqual([ORIGINAL_KEY, 'upload:abc'].sort());
    expect(m.settings.me).toBe('Tab A person');
  });
});

describe('Reset to original', () => {
  it('the confirmation says who is affected', () => {
    expect(resetMessage(true, false)).toMatch(/everyone using this link/i);
    expect(resetMessage(false, false)).toMatch(/this browser/i);
    expect(resetMessage(false, true)).toMatch(/uploaded file is removed/i);
  });
  it('a reset in one tab wins over the other tab\'s stale copy (old tasks and edits are not resurrected)', () => {
    const d = baseDoc();
    const edited = withWs(addTaskDoc(d, 'Before reset'), w => w);
    const reset = withWs(edited, () => ({ ...ws(baseDoc()) }));
    const m = mergeDoc(edited, reset, edited); // remote unchanged since this tab's base
    expect(ws(m).tasks.some(t => t.title === 'Before reset')).toBe(false);
  });
});

describe('copilot conversations are per browser, never in the shared workspace', () => {
  const oldConversation = { history: [{ role: 'user', parts: [{ text: 'old question' }] }], turns: [{ id: 'Q-old', question: 'old question' }] };
  it('migration: a conversation left in the shared row by an older version is dropped on load, and the next save removes it', async () => {
    const f = fakeSupabase(); vi.stubGlobal('fetch', f.fetchFn);
    const d = baseDoc();
    const legacy = { ...d, workspaces: { [ORIGINAL_KEY]: { ...ws(d), copilot: oldConversation } } };
    f.rows.set('default', { id: 'default', doc: legacy, updated_at: '2026-01-01T00:00:00Z' });
    const shared = await supabaseStore('https://abcd1234.supabase.co', 'k', 'default');
    const loaded = (await shared.load())!;
    expect('copilot' in ws(loaded)).toBe(false);
    expect(ws(loaded).tasks.length).toBe(ws(d).tasks.length); // everything else is kept
    await shared.save(withWs(loaded, w => w));
    expect('copilot' in (f.rows.get('default')!.doc as AppDoc).workspaces[ORIGINAL_KEY]).toBe(false);
  });
  it('parseDoc drops it for any stored document (also this browser\'s offline copy)', () => {
    const d = baseDoc();
    const p = parseDoc(JSON.parse(JSON.stringify({ ...d, workspaces: { [ORIGINAL_KEY]: { ...ws(d), copilot: oldConversation } } })))!;
    expect('copilot' in ws(p)).toBe(false);
  });
  it('the per-browser store keeps one conversation per dataset and Reset can forget one', () => {
    const kv = memKV();
    const turn = { id: 'Q1', at: '', question: 'q', asOf: '2025-04-20', dataset: 'Original dataset', answer: 'a', steps: [], proposals: [], grounding: null, error: null, rounds: 1 };
    saveConversation(kv, ORIGINAL_KEY, withTurn(EMPTY_CONVERSATION, turn, []));
    expect(loadConversation(kv, ORIGINAL_KEY).turns.map(t => t.id)).toEqual(['Q1']);
    expect(loadConversation(kv, 'upload:abc').turns).toEqual([]);
    forgetConversation(kv, ORIGINAL_KEY);
    expect(loadConversation(kv, ORIGINAL_KEY).turns).toEqual([]);
    kv.setItem('growth-center:conversation:bad', '{not json');
    expect(loadConversation(kv, 'bad')).toEqual(EMPTY_CONVERSATION);
  });
});

describe('opening the app never writes unless something really changed (live QA: "Saving…" on open)', () => {
  it('Supabase: load → no write; one edit → exactly one write', async () => {
    const f = fakeSupabase(); vi.stubGlobal('fetch', f.fetchFn);
    f.rows.set('default', { id: 'default', doc: JSON.parse(JSON.stringify(baseDoc())), updated_at: '2026-01-01T00:00:00Z' });
    const shared = await supabaseStore('https://abcd1234.supabase.co', 'k', 'default');
    const loaded = (await shared.load())!;
    const shown = ensureWorkspace(loaded, ORIGINAL_KEY, ds, END); // what the app renders on open
    expect(initialWriteNeeded(shared.raw!(), shown)).toBe(false);
    expect(f.calls.filter(c => c.startsWith('POST'))).toHaveLength(0);
    const saver = makeSaver(shared, () => {}, 0, localStore(memKV()));
    saver.schedule(addTaskDoc(shown, 'One real change'));
    await vi.waitFor(() => expect(f.calls.filter(c => c.startsWith('POST'))).toHaveLength(1));
    await new Promise(r => setTimeout(r, 30));
    expect(f.calls.filter(c => c.startsWith('POST'))).toHaveLength(1);
  });
  it('this browser\'s copy: unchanged on load → no write; a fresh browser or a one-time migration → one write, then never again', async () => {
    const kv = memKV(); const st = localStore(kv);
    expect(await st.load()).toBeNull();
    const fresh = ensureWorkspace(emptyDoc(), ORIGINAL_KEY, ds, END);
    expect(initialWriteNeeded(st.raw!(), fresh)).toBe(true); // brand-new workspace: write once
    await st.save(fresh);
    const again = ensureWorkspace((await st.load())!, ORIGINAL_KEY, ds, END);
    expect(initialWriteNeeded(st.raw!(), again)).toBe(false);
    // a legacy row (conversation inside the shared doc) is migrated once
    kv.setItem('risa-growth-center:doc:v1', JSON.stringify({ ...fresh, workspaces: { [ORIGINAL_KEY]: { ...ws(fresh), copilot: { history: [], turns: [] } } } }));
    const migrated = ensureWorkspace((await st.load())!, ORIGINAL_KEY, ds, END);
    expect(initialWriteNeeded(st.raw!(), migrated)).toBe(true);
    await st.save(migrated);
    expect(initialWriteNeeded((await st.load(), st.raw!()), ensureWorkspace((await st.load())!, ORIGINAL_KEY, ds, END))).toBe(false);
  });
  it('key order alone is not a change', () => {
    const d = baseDoc();
    const reordered = JSON.parse(JSON.stringify({ settings: d.settings, workspaces: d.workspaces, updated_at: d.updated_at, version: d.version, kind: d.kind }));
    expect(initialWriteNeeded(reordered, d)).toBe(false);
  });
});
