// The small "Ask" icon on a data card's header (or on a row): opens the copilot about that section. No model call.
import type { About } from '../copilot/sections';
import { SECTIONS } from '../copilot/sections';
import { askCopilot } from './ask';

export function AskButton({ about, testid = 'ask' }: { about: About; testid?: string }) {
  const what = `${SECTIONS[about.section].label}${about.entities.length ? ` — ${about.entities.map(e => e.label).join(', ')}` : ''}`;
  return (
    <button className="btn icon ask-btn" title={`Ask the Copilot about: ${what}`} aria-label={`Ask the Copilot about ${what}`} data-testid={testid} data-section={about.section}
      onClick={e => { e.preventDefault(); e.stopPropagation(); askCopilot({ about }); }}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><circle cx="5.5" cy="7" r=".8" fill="currentColor" /><circle cx="8" cy="7" r=".8" fill="currentColor" /><circle cx="10.5" cy="7" r=".8" fill="currentColor" /></svg>
    </button>
  );
}
