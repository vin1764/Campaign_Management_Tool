// Copilot conversations are kept PER BROWSER (localStorage, one per dataset) — never in the shared Supabase workspace.
// Tasks the copilot proposes become shared only when the user clicks Yes: acceptProposal() is the single path, it
// passes { by: 'ai', confirmedByUser: true } to addTask(), and returns both the new workspace (shared) and the
// updated conversation (local).
import { addTask, type TaskDraft, type Workspace } from '../engine/workspace';
import type { GContent, Turn } from './loop';
import type { TaskProposal } from './tools';

export interface CopilotState { history: GContent[]; turns: Turn[] }
export const MAX_TURNS_KEPT = 30;
export const EMPTY_CONVERSATION: CopilotState = { history: [], turns: [] };

// ---- per-browser store
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export const conversationKey = (datasetKey: string) => `growth-center:conversation:${datasetKey}`;

export function loadConversation(kv: KV, datasetKey: string): CopilotState {
  try {
    const raw = kv.getItem(conversationKey(datasetKey));
    const c = raw ? JSON.parse(raw) : null;
    return c && Array.isArray(c.turns) && Array.isArray(c.history) ? { history: c.history, turns: c.turns } : EMPTY_CONVERSATION;
  } catch { return EMPTY_CONVERSATION; }
}
export function saveConversation(kv: KV, datasetKey: string, c: CopilotState): void {
  try {
    if (!c.turns.length && !c.history.length) kv.removeItem(conversationKey(datasetKey));
    else kv.setItem(conversationKey(datasetKey), JSON.stringify({ history: c.history, turns: c.turns.slice(-MAX_TURNS_KEPT) }));
  } catch { /* storage full or blocked: the conversation just isn't kept */ }
}
export const forgetConversation = (kv: KV, datasetKey: string) => { try { kv.removeItem(conversationKey(datasetKey)); } catch { /* blocked */ } };

// ---- pure conversation updates
export const withTurn = (c: CopilotState, turn: Turn, history: GContent[]): CopilotState => ({ history, turns: [...c.turns, turn].slice(-MAX_TURNS_KEPT) });
/** Drop one turn (used by Retry: the failed turn is replaced by the new attempt). History is unaffected — failed turns never enter it. */
export const removeTurn = (c: CopilotState, turnId: string): CopilotState => ({ history: c.history, turns: c.turns.filter(t => t.id !== turnId) });

export function proposalToDraft(p: TaskProposal): TaskDraft {
  // the live KPI is inferred from the proposal's KPI wording (one of the engine's metrics, or none)
  const k = p.kpi.toLowerCase();
  const metric = /turn-?up|show-?up|came|attend/.test(k) ? 'show_up_rate' : /cost per visitor/.test(k) ? 'cost_per_visitor' : /cost per registration/.test(k) ? 'cost_per_registration'
    : /confirm/.test(k) ? 'confirmed_rate' : /regist/.test(k) ? 'reg_rate' : null;
  return { title: p.title, description: p.rationale, campaign_id: p.campaign_id, owner: p.owner, due: p.deadline, status: 'todo', priority: 'P1', kpi: p.kpi, kpi_target: p.kpi_target, evidence: p.rationale,
    kpi_metric: metric ? { metric, campaign_id: p.campaign_id } : null };
}

const mark = (c: CopilotState, turnId: string, proposalId: string, state: 'accepted' | 'declined'): CopilotState =>
  ({ history: c.history, turns: c.turns.map(t => (t.id !== turnId ? t : { ...t, proposals: t.proposals.map(p => (p.id === proposalId ? { ...p, state } : p)) })) });
const pendingProposal = (c: CopilotState, turnId: string, proposalId: string) => c.turns.find(t => t.id === turnId)?.proposals.find(x => x.id === proposalId);

/** User clicked Yes (possibly after editing the fields): create the task (shared) as created_by "ai". */
export function acceptProposal(w: Workspace, c: CopilotState, turnId: string, proposalId: string, draft: TaskDraft, me: string): { ws: Workspace; conversation: CopilotState } {
  const p = pendingProposal(c, turnId, proposalId);
  if (!p || p.state !== 'pending') throw new Error('This proposal is no longer pending.');
  const withTask = addTask(w, draft, { by: 'ai', confirmedByUser: true });
  return { ws: { ...withTask, activity: [...withTask.activity, { at: new Date().toISOString(), by: 'user', text: `${me} confirmed a copilot-proposed task: ${draft.title}` }] }, conversation: mark(c, turnId, proposalId, 'accepted') };
}

export function declineProposal(w: Workspace, c: CopilotState, turnId: string, proposalId: string, me: string): { ws: Workspace; conversation: CopilotState } {
  const title = pendingProposal(c, turnId, proposalId)?.proposal.title ?? '';
  return { ws: { ...w, activity: [...w.activity, { at: new Date().toISOString(), by: 'user', text: `${me} declined a copilot-proposed task: ${title}` }] }, conversation: mark(c, turnId, proposalId, 'declined') };
}
