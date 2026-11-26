// Copilot state kept per dataset in the workspace, and the confirmation flow for proposed tasks.
// A copilot task exists ONLY after the user clicks Yes: acceptProposal() is the single path, and it passes
// { by: 'ai', confirmedByUser: true } to addTask().
import { addTask, type TaskDraft, type Workspace } from '../engine/workspace';
import type { GContent, Turn } from './loop';
import type { TaskProposal } from './tools';

export interface CopilotState { history: GContent[]; turns: Turn[] }
export const MAX_TURNS_KEPT = 30;

export const getCopilot = (w: Workspace): CopilotState => ({ history: (w.copilot?.history ?? []) as GContent[], turns: (w.copilot?.turns ?? []) as Turn[] });

export function withTurn(w: Workspace, turn: Turn, history: GContent[]): Workspace {
  const c = getCopilot(w);
  return { ...w, copilot: { history, turns: [...c.turns, turn].slice(-MAX_TURNS_KEPT) } };
}

/** Drop one turn (used by Retry: the failed turn is replaced by the new attempt). History is unaffected — failed turns never enter it. */
export const removeTurn = (w: Workspace, turnId: string): Workspace => { const c = getCopilot(w); return { ...w, copilot: { history: c.history, turns: c.turns.filter(t => t.id !== turnId) } }; };

export const clearConversation = (w: Workspace): Workspace => ({ ...w, copilot: { history: [], turns: [] } });

export function proposalToDraft(p: TaskProposal): TaskDraft {
  return { title: p.title, description: p.rationale, campaign_id: p.campaign_id, owner: p.owner, due: p.deadline, status: 'todo', priority: 'P1', kpi: p.kpi, kpi_target: p.kpi_target, evidence: p.rationale };
}

function mark(w: Workspace, turnId: string, proposalId: string, state: 'accepted' | 'declined'): Workspace {
  const c = getCopilot(w);
  return { ...w, copilot: { history: c.history, turns: c.turns.map(t => (t.id !== turnId ? t : { ...t, proposals: t.proposals.map(p => (p.id === proposalId ? { ...p, state } : p)) })) } };
}

/** User clicked Yes (possibly after editing the fields): create the task as created_by "ai". */
export function acceptProposal(w: Workspace, turnId: string, proposalId: string, draft: TaskDraft, me: string): Workspace {
  const p = getCopilot(w).turns.find(t => t.id === turnId)?.proposals.find(x => x.id === proposalId);
  if (!p || p.state !== 'pending') throw new Error('This proposal is no longer pending.');
  const withTask = addTask(w, draft, { by: 'ai', confirmedByUser: true });
  return { ...mark(withTask, turnId, proposalId, 'accepted'), activity: [...withTask.activity, { at: new Date().toISOString(), by: 'user', text: `${me} confirmed a copilot-proposed task: ${draft.title}` }] };
}

export function declineProposal(w: Workspace, turnId: string, proposalId: string, me: string): Workspace {
  const m = mark(w, turnId, proposalId, 'declined');
  const title = getCopilot(w).turns.find(t => t.id === turnId)?.proposals.find(x => x.id === proposalId)?.proposal.title ?? '';
  return { ...m, activity: [...m.activity, { at: new Date().toISOString(), by: 'user', text: `${me} declined a copilot-proposed task: ${title}` }] };
}
