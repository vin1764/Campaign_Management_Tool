// "How to test this": what a grader can change, and four checks to try. No numbers are written here on purpose —
// every number comes from the active data, so the checks work on any dataset.

const HOW_TO_CHANGE: [string, string][] = [
  ['Upload a file', 'Top bar → Data → Upload .xlsx. Any workbook in the attendee format; the validator says what is wrong, by sheet and column, and how to fix it.'],
  ['Download, edit in Excel, re-upload', 'Top bar → Data → Download data (.xlsx) gives the active dataset with your data edits applied, in the upload format. Change anything, then Upload .xlsx.'],
  ['Edit the data here (with undo)', 'Manage → Data edits → New data edit: change a registration status, add or remove a check-in, change daily spend or a target (campaign owner and dates in Manage → Campaigns). Each edit is logged and can be undone from its ⋯ menu; Reset all edits goes back to the source.'],
  ['Change the assumptions', 'Settings: venue capacity, expected show-up before the fest, walk-ins, the cost rule and the Fix floor (more under Advanced). Every screen and the copilot recompute.'],
  ['Apply a decision to the plan', 'Channels: click a decision (Invest more / Keep / Fix / Stop) → the sheet says what changes → Apply. Plan only, never the data; undo in Manage → Decision log.'],
  ['Edit the 2026 plan', 'Settings → Advanced → 2026 plan → Edit plan: targets, tiers, guardrails, the five bets and their scale / change / stop rules. Only the plan cards, pace, guardrails and bet flags move — never a campaign decision. Reset to the plan file restores it.'],
  ['Replay history', 'Top bar → Data up to: pick any date (or Before the fest / Latest). Nothing after that date is used.'],
  ['Start over', 'Top bar → Data → Reset to original: original data, no edits, Sample tasks. With shared saving on, this resets it for everyone using the link (it asks first).'],
];

const SUGGESTED_CHECKS: [string, string][] = [
  ['A data edit moves every screen', 'Note the visitors on Overview. In Manage → Data edits, remove one check-in where the person was let in. Overview, Channels (that campaign\'s show-up) and the copilot\'s answer all change together; Undo restores them.'],
  ['The decision follows the rules', 'Channels: open a campaign\'s "Why". In Settings, lower the Stop cost ratio and save: decisions change on Channels and Diagnose. Reset to defaults restores them.'],
  ['Replay to before the fest', 'Click Before the fest. Visitors become a projection marked est., steps after Confirmed say "not yet", and Could gain only covers the steps before the fest.'],
  ['Close the loop', 'Diagnose: Create task on the top problem. Manage → Tasks → open it: the KPI shows baseline → now → target. Make a data edit on that campaign and watch "now" move.'],
  ['Ask the copilot, then check it', 'Click the speech-bubble Ask on any card (no AI call yet), pick a suggestion. Open "Sources": every number in the answer matches the dashboard (the ✓ Numbers checked badge). Ask something the data cannot answer, e.g. a ticket price: it says so.'],
];

export function HowToTest({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="How to test this" onClick={onClose}>
      <div className="dialog howto" data-testid="howto" onClick={e => e.stopPropagation()}>
        <header><h3>How to test this</h3><span className="spacer" /><button className="btn small" onClick={onClose} data-testid="howto-close">Close</button></header>
        <div className="content">
          <h4>What you can change</h4>
          <dl>{HOW_TO_CHANGE.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <h4>Five checks to try</h4>
          <ol>{SUGGESTED_CHECKS.map(([k, v]) => <li key={k}><b>{k}.</b> {v}</li>)}</ol>
          <p className="hint">The copilot uses a free AI quota shared by everyone: at most 6 questions per 10 minutes per browser, repeated questions are answered from a cache, and if the day's quota runs out the panel says so. Every number it gives is also on the dashboard screens.</p>
        </div>
      </div>
    </div>
  );
}
