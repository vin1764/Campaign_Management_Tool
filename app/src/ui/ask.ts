// Open the copilot from anywhere with a drafted question. Nothing is sent: the question waits in the input box
// until the person presses Send (no model call on click).
export interface AskDetail { about: string; question: string }
export const ASK_EVENT = 'growth-center:ask';
export const askCopilot = (detail: AskDetail) => window.dispatchEvent(new CustomEvent<AskDetail>(ASK_EVENT, { detail }));
