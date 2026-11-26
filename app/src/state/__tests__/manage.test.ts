// Step 1 acceptance: data edits are an overlay that flows into analytics, can be undone/reset, and survives a reload.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buildDataset, type Edit, type SourcePack } from '../../engine/data';
import { snapshot } from '../../engine/metrics';
import { addCheckinEdit, campaignEdit, deleteCheckinEdit, editDiff, endOfDayIST, spendEdit, statusEdit, targetEdit, undoEdit } from '../../engine/edits';
import { addTask } from '../../engine/workspace';
import { emptyDoc, ensureWorkspace, ORIGINAL_KEY, parseDoc, updateWorkspace } from '../appDoc';
import { localStore, normalizeSupabaseUrl, pickStore, SUPABASE_TABLE, type KV } from '../storage';

const src = JSON.parse(readFileSync(new URL('../../../public/data/source.json', import.meta.url), 'utf8')) as SourcePack;
const pristine = JSON.stringify(src);
const ds0 = buildDataset(src);
const END = '2025-04-20';
const who = { by: 'user' as const, actor: 'Meera (test)', now: '2026-01-01T00:00:00.000Z' };
const snap = (edits: Edit[]) => snapshot(buildDataset(src, edits), END);
const base = snapshot(ds0, END);

// a confirmed registrant who attended, with exactly one verified admission record
const admissions = new Map<string, number>();
for (const c of ds0.tables.checkins) if (c.result === 'admitted' && c.verification === 'verified') admissions.set(c.person_id, (admissions.get(c.person_id) ?? 0) + 1);
const reg = ds0.tables.registrations.find(r => admissions.get(r.person_id) === 1)!;
const theCheckin = ds0.tables.checkins.find(c => c.person_id === reg.person_id && c.result === 'admitted')!;

function memoryKV(): KV & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: k => { data.delete(k); } };
}

describe('acceptance: edits flow into analytics immediately', () => {
  it('cancelling a confirmed registration lowers confirmed and the funnel', () => {
    const e = statusEdit(ds0, reg.registration_id, 'cancelled', endOfDayIST(END), who);
    expect(e.before).toEqual({ status: 'confirmed' });
    const s = snap([e]);
    expect(s.totals.confirmed).toBe(base.totals.confirmed - 1);
    expect(s.totals.cancelled).toBe(base.totals.cancelled + 1);
    expect(s.totals.funnel.confirmed).toBe(base.totals.funnel.confirmed - 1);
    expect(s.totals.funnel.reachedGate).toBe(base.totals.funnel.reachedGate - 1);
    expect(s.totals.funnel.admitted).toBe(base.totals.funnel.admitted - 1);
    // they still came: now counted as "attended without confirming", total visitors unchanged
    expect(s.totals.side.attendedWithoutConfirming).toBe(base.totals.side.attendedWithoutConfirming + 1);
    expect(s.totals.visitors).toBe(base.totals.visitors);
    const c = s.campaigns.find(x => x.campaign_id === reg.campaign_id)!, c0 = base.campaigns.find(x => x.campaign_id === reg.campaign_id)!;
    expect(c.funnel.confirmed).toBe(c0.funnel.confirmed - 1);
  });

  it('a status change dated later does not leak into an earlier snapshot', () => {
    const e = statusEdit(ds0, reg.registration_id, 'cancelled', endOfDayIST(END), who);
    expect(snapshot(buildDataset(src, [e]), '2025-04-19').totals.confirmed).toBe(snapshot(ds0, '2025-04-19').totals.confirmed);
  });

  it("deleting the visitor's check-in lowers verified visitors (total and campaign)", () => {
    const e = deleteCheckinEdit(ds0, theCheckin.event_id, who);
    const s = snap([e]);
    expect(base.totals.visitors).toBe(2050);
    expect(s.totals.visitors).toBe(2049);
    expect(s.campaigns.find(x => x.campaign_id === reg.campaign_id)!.visitors).toBe(base.campaigns.find(x => x.campaign_id === reg.campaign_id)!.visitors - 1);
  });

  it('adding a verified admission for a non-visitor adds exactly one visitor', () => {
    const p = ds0.tables.registrations.find(r => !admissions.has(r.person_id) && ds0.tables.people.find(q => q.person_id === r.person_id)?.person_type === 'external')!;
    const e = addCheckinEdit(ds0, p.person_id, { result: 'admitted', verification: 'verified', occurredAt: '2025-04-13T12:00:00+05:30' }, who);
    expect(snap([e]).totals.visitors).toBe(2051);
    expect(snap([e]).totals.funnel.registered).toBe(base.totals.funnel.registered);
  });

  it('spend, target and campaign edits change the analytics', () => {
    const row = ds0.tables.daily.find(d => d.marketing_spend_inr > 0)!;
    const s1 = snap([spendEdit(ds0, row.activity_id, row.marketing_spend_inr + 5000, who)]);
    expect(s1.totals.spend).toBe(base.totals.spend + 5000);
    const t = base.targets!;
    const s2 = snap([targetEdit(ds0, t.target_version, { unique_external_visitors_goal: 3000 }, who)]);
    expect(s2.targets!.unique_external_visitors_goal).toBe(3000);
    expect(s2.projection.goalVisitors).toBe(3000);
    const cm = ds0.tables.campaigns[0];
    const s3 = snap([campaignEdit(ds0, cm.campaign_id, { owner_name: 'New Owner', owner_id: null }, who)]);
    expect(s3.campaigns.find(c => c.campaign_id === cm.campaign_id)!.owner_name).toBe('New Owner');
  });

  it('Reset (no edits) restores 2,050; undo removes exactly one edit', () => {
    const edits = [deleteCheckinEdit(ds0, theCheckin.event_id, who), statusEdit(ds0, reg.registration_id, 'cancelled', endOfDayIST(END), who)];
    expect(snap(edits).totals.visitors).toBe(2049);
    expect(snap(undoEdit(edits, edits[0].id)).totals.visitors).toBe(2050);
    expect(undoEdit(edits, edits[0].id)).toHaveLength(1);
    expect(snap([]).totals.visitors).toBe(2050);
  });

  it('the original source is never modified', () => {
    buildDataset(src, [deleteCheckinEdit(ds0, theCheckin.event_id, who), spendEdit(ds0, ds0.tables.daily[0].activity_id, 1, who)]);
    expect(JSON.stringify(src)).toBe(pristine);
  });

  it('edit log carries who, when and before → after', () => {
    const e = spendEdit(ds0, ds0.tables.daily[0].activity_id, 999, who);
    expect([e.actor, e.at, e.by]).toEqual([who.actor, who.now, 'user']);
    expect(editDiff(e)).toEqual([{ field: 'marketing_spend_inr', before: ds0.tables.daily[0].marketing_spend_inr, after: 999 }]);
    expect(e.summary).toMatch(/→ ₹999/);
  });

  it('invalid edits are refused with a reason', () => {
    expect(() => statusEdit(ds0, reg.registration_id, 'confirmed', endOfDayIST(END), who)).toThrow(/already confirmed/);
    expect(() => statusEdit(ds0, reg.registration_id, 'cancelled', '2024-01-01T00:00:00+05:30', who)).toThrow(/before the registration/);
    expect(() => statusEdit(ds0, 'NOPE', 'cancelled', endOfDayIST(END), who)).toThrow(/not found/);
    expect(() => spendEdit(ds0, ds0.tables.daily[0].activity_id, 'lots', who)).toThrow(/must be a number/);
    expect(() => targetEdit(ds0, base.targets!.target_version, { registration_goal: -1 }, who)).toThrow(/negative/);
    expect(() => campaignEdit(ds0, ds0.tables.campaigns[0].campaign_id, { planned_end_at: '2020-01-01T00:00:00+05:30' }, who)).toThrow(/before planned start/);
  });
});

describe('acceptance: everything survives a page reload (one JSON document)', () => {
  it('edits, tasks and campaign metadata round-trip through storage and give the same numbers', async () => {
    const kv = memoryKV();
    let doc = ensureWorkspace(emptyDoc(), ORIGINAL_KEY, ds0, END);
    const e = deleteCheckinEdit(ds0, theCheckin.event_id, who);
    doc = updateWorkspace(doc, ORIGINAL_KEY, w => ({ ...w, edits: [...w.edits, e], campaignMeta: { C01: { status: 'scaling', planned_budget_inr: 50000, notes: 'n' } } }));
    doc = updateWorkspace(doc, ORIGINAL_KEY, w => addTask(w, { title: 'Call colleges', description: '', campaign_id: 'C04', owner: 'Meera Iyer', due: '2025-04-25', status: 'todo', priority: 'P1', kpi: 'registrations', kpi_target: 50 }, { by: 'user' }));
    await localStore(kv).save(doc);
    expect(kv.data.size).toBe(1); // one document

    const reloaded = (await localStore(kv).load())!;
    const w = reloaded.workspaces[ORIGINAL_KEY];
    expect(w.edits).toEqual(doc.workspaces[ORIGINAL_KEY].edits);
    expect(w.campaignMeta.C01).toEqual({ status: 'scaling', planned_budget_inr: 50000, notes: 'n' });
    expect(w.tasks.at(-1)).toMatchObject({ title: 'Call colleges', kpi_target: 50, created_by: 'user' });
    expect(snapshot(buildDataset(src, w.edits), END).totals.visitors).toBe(2049);
  });

  it('corrupt or foreign storage content is ignored, not crashed on', async () => {
    const kv = memoryKV();
    kv.setItem('risa-growth-center:doc:v1', '{not json');
    expect(await localStore(kv).load()).toBeNull();
    expect(parseDoc({ kind: 'something-else' })).toBeNull();
  });

  it('each dataset gets its own workspace, seeded from that dataset', () => {
    const doc = ensureWorkspace(emptyDoc(), ORIGINAL_KEY, ds0, END);
    expect(doc.workspaces[ORIGINAL_KEY].tasks.every(t => t.created_by === 'seed' && t.label === 'Sample')).toBe(true);
    expect(ensureWorkspace(doc, ORIGINAL_KEY, ds0, END)).toBe(doc); // existing workspace is kept as-is
  });
});

import { dueWithin7, isOverdue } from '../taskFilters';
import chat from '../../../api/chat';

describe('task filters are relative to the as-of date', () => {
  const t = (due: string | null, status: 'todo' | 'doing' | 'done' = 'todo') => ({ id: 'x', title: 't', description: '', campaign_id: null, owner: 'o', due, status, priority: 'P1' as const, created_by: 'user' as const, created_at: '' });
  it('overdue = deadline before the as-of date and not done', () => {
    expect(isOverdue(t('2025-04-10'), '2025-04-12')).toBe(true);
    expect(isOverdue(t('2025-04-10', 'done'), '2025-04-12')).toBe(false);
    expect(isOverdue(t('2025-04-12'), '2025-04-12')).toBe(false);
    expect(isOverdue(t(null), '2025-04-12')).toBe(false);
  });
  it('due in 7 days = from the as-of date to 7 days after it', () => {
    expect(dueWithin7(t('2025-04-12'), '2025-04-12')).toBe(true);
    expect(dueWithin7(t('2025-04-19'), '2025-04-12')).toBe(true);
    expect(dueWithin7(t('2025-04-20'), '2025-04-12')).toBe(false);
    expect(dueWithin7(t('2025-04-11'), '2025-04-12')).toBe(false);
  });
});

describe('api/chat stub', () => {
  const call = (method: string) => {
    const out: { code?: number; body?: unknown; headers: Record<string, string> } = { headers: {} };
    const res: any = { status(c: number) { out.code = c; return res; }, json(b: unknown) { out.body = b; return res; }, setHeader(k: string, v: string) { out.headers[k] = v; } };
    void chat({ method } as any, res);
    return out;
  };
  it('POST answers 501 "copilot not configured"', () => {
    const r = call('POST');
    expect(r.code).toBe(501);
    expect((r.body as { error: string }).error).toBe('copilot not configured');
  });
  it('GET reports not configured; other methods are 405', () => {
    expect(call('GET')).toMatchObject({ code: 200, body: { configured: false, model: null } });
    expect(call('PUT').code).toBe(405);
  });
});

import { makeSaver } from '../saver';
import type { DocStore } from '../storage';

describe('saving policy (bug: a change made < 400 ms before a reload was lost)', () => {
  const doc = (n: number) => ({ ...emptyDoc(), updated_at: String(n) });
  const fakeStore = (kind: 'local' | 'supabase') => {
    const saved: string[] = [];
    const s: DocStore = { kind, label: kind, load: async () => null, save: async d => { saved.push(d.updated_at); } };
    return { s, saved };
  };
  it('localStorage saves immediately — nothing is pending', () => {
    const { s, saved } = fakeStore('local');
    const sv = makeSaver(s, () => {}, 400, fakeStore('local').s);
    sv.schedule(doc(1));
    expect(saved).toEqual(['1']);
    expect(sv.pending()).toBe(false);
  });
  it('network store is debounced to the latest doc, and flush() writes a pending change at once (page hide / close)', () => {
    vi.useFakeTimers();
    const { s, saved } = fakeStore('supabase');
    const backup = fakeStore('local');
    const sv = makeSaver(s, () => {}, 400, backup.s);
    sv.schedule(doc(1)); sv.schedule(doc(2));
    expect(saved).toEqual([]);
    vi.advanceTimersByTime(400);
    expect(saved).toEqual(['2']);
    sv.schedule(doc(3));
    expect(sv.pending()).toBe(true);
    sv.flush();
    expect(saved).toEqual(['2', '3']);
    expect(backup.saved).toEqual(['1', '2', '3']); // every change is kept in this browser at once (never lost)
    vi.advanceTimersByTime(1000);
    expect(saved).toEqual(['2', '3']); // no double write
    vi.useRealTimers();
  });
});

describe('Supabase URL from the dashboard (live bug: …/rest/v1/rest/v1/growth_workspace → 404)', () => {
  it('normalizeSupabaseUrl trims spaces, trailing slashes and a trailing /rest/v1', () => {
    const base = 'https://abcd1234.supabase.co';
    for (const raw of [base, `${base}/`, `  ${base}  `, `${base}/rest/v1`, `${base}/rest/v1/`, ` ${base}/REST/V1// `, `${base}//rest/v1`])
      expect(normalizeSupabaseUrl(raw)).toBe(base);
    expect(normalizeSupabaseUrl(undefined)).toBe('');
    expect(normalizeSupabaseUrl('   ')).toBe('');
    expect(normalizeSupabaseUrl('https://db.example.com/supabase')).toBe('https://db.example.com/supabase'); // other paths are kept
  });
  it('pickStore with the dashboard URL requests /rest/v1/growth_workspace exactly once', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (u: string | URL | Request) => {
      urls.push(String(u instanceof Request ? u.url : u));
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    try {
      const store = await pickStore({ VITE_SUPABASE_URL: ' https://abcd1234.supabase.co/rest/v1/ ', VITE_SUPABASE_ANON_KEY: 'anon-test-key' });
      expect(store.kind).toBe('supabase');
      expect(await store.load()).toBeNull();
      expect(urls).toHaveLength(1);
      expect(urls[0].startsWith(`https://abcd1234.supabase.co/rest/v1/${SUPABASE_TABLE}?`)).toBe(true);
      expect(urls[0]).not.toContain('/rest/v1/rest/v1');
    } finally { vi.unstubAllGlobals(); }
  });
});
