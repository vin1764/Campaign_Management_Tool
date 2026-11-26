// Three-way merge of the shared document, used when another tab or person saved since this tab last synced.
// base = the document as last seen on the server by this tab; local = this tab's document; remote = the server's now.
// Items are merged by id: an item changed on one side only takes that side; changed on both → this tab's (newest save)
// wins; added on either side is kept; deleted on one side and untouched on the other is deleted. So two people editing
// different tasks both keep their change, and a deletion is not resurrected by the other side's stale copy.

import type { AppDoc } from './appDoc';
import type { Workspace } from '../engine/workspace';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Whole-value three-way: if this tab did not change it since base, take the remote value. */
export function mergeValue<T>(base: T | undefined, local: T, remote: T): T {
  return base !== undefined && same(local, base) ? remote : local;
}

export function mergeById<T extends { id: string }>(base: readonly T[] | undefined, local: readonly T[], remote: readonly T[]): T[] {
  const b = new Map((base ?? []).map(x => [x.id, x])), l = new Map(local.map(x => [x.id, x])), r = new Map(remote.map(x => [x.id, x]));
  const ids = [...local.map(x => x.id), ...remote.filter(x => !l.has(x.id)).map(x => x.id)];
  const out: T[] = [];
  for (const id of ids) {
    const bi = b.get(id), li = l.get(id), ri = r.get(id);
    if (li && ri) out.push(bi && same(li, bi) ? ri : li);
    else if (li) { if (!(bi && same(li, bi))) out.push(li); }      // remote deleted it: keep only if this tab changed it
    else if (ri) { if (!(bi && same(ri, bi))) out.push(ri); }      // this tab deleted it: keep only if remote changed it
  }
  return out;
}

export function mergeRecord<V>(base: Record<string, V> | undefined, local: Record<string, V>, remote: Record<string, V>): Record<string, V> {
  const toList = (o: Record<string, V> | undefined) => Object.entries(o ?? {}).map(([id, v]) => ({ id, v }));
  return Object.fromEntries(mergeById(base ? toList(base) : undefined, toList(local), toList(remote)).map(x => [x.id, x.v]));
}

type Activity = Workspace['activity'][number];
const actKey = (a: Activity) => `${a.at}|${a.by}|${a.text}`;
function mergeActivity(local: Activity[], remote: Activity[]): Activity[] {
  const seen = new Map<string, Activity>();
  for (const a of [...remote, ...local]) seen.set(actKey(a), a);
  return [...seen.values()].sort((x, y) => x.at.localeCompare(y.at));
}

export function mergeWorkspace(base: Workspace | undefined, local: Workspace, remote: Workspace): Workspace {
  const edits = mergeById(base?.edits, local.edits, remote.edits);
  return {
    ...local,
    version: Math.max(local.version ?? 0, remote.version ?? 0),
    // the overlay is applied in order, so keep edits chronological
    edits: edits.map((e, i) => ({ e, i })).sort((x, y) => x.e.at.localeCompare(y.e.at) || x.i - y.i).map(x => x.e),
    tasks: mergeById(base?.tasks, local.tasks, remote.tasks),
    bets: mergeById(base?.bets, local.bets ?? [], remote.bets ?? []),
    campaignMeta: mergeRecord(base?.campaignMeta, local.campaignMeta, remote.campaignMeta),
    assumptions: mergeValue(base?.assumptions, local.assumptions, remote.assumptions),
    activity: mergeActivity(local.activity, remote.activity),
    copilot: mergeCopilot(base?.copilot, local.copilot, remote.copilot),
  };
}

/** Conversations: turns by id; the model history follows whichever side has the newer conversation. */
function mergeCopilot(base: Workspace['copilot'], local: Workspace['copilot'], remote: Workspace['copilot']): Workspace['copilot'] {
  if (!local) return remote; if (!remote) return local;
  const turns = mergeById(base?.turns as { id: string }[] | undefined, local.turns as { id: string }[], remote.turns as { id: string }[]);
  return { history: mergeValue(base?.history, local.history, remote.history), turns };
}

export function mergeDoc(base: AppDoc | null, local: AppDoc, remote: AppDoc): AppDoc {
  const keys = new Set([...Object.keys(local.workspaces), ...Object.keys(remote.workspaces)]);
  const workspaces: AppDoc['workspaces'] = {};
  for (const k of keys) {
    const l = local.workspaces[k], r = remote.workspaces[k], b = base?.workspaces[k];
    workspaces[k] = l && r ? mergeWorkspace(b, l, r) : (l ?? r)!;
  }
  return {
    ...local,
    updated_at: local.updated_at > remote.updated_at ? local.updated_at : remote.updated_at,
    workspaces,
    settings: { me: local.settings.me, asOf: { ...remote.settings.asOf, ...local.settings.asOf } },
  };
}
