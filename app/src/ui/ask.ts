// Open the copilot "about" a section from anywhere. Nothing is sent: the copilot shows an "About" chip, focuses the
// input and offers up to 3 computed suggestions; the model is called only when the person picks one or types.
import type { About } from '../copilot/sections';
export interface AskDetail { about: About; question?: string }
export const ASK_EVENT = 'growth-center:ask';
export const askCopilot = (detail: AskDetail) => window.dispatchEvent(new CustomEvent<AskDetail>(ASK_EVENT, { detail }));
