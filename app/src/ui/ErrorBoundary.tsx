// A view that cannot render this data shows why, with a way out — never a white screen.
// One boundary per page and one for the copilot panel (App), plus one around the whole app (main.tsx).
import { Component, type ReactNode } from 'react';

interface Props { label: string; children: ReactNode; onReset?: () => void; resetLabel?: string; resetKey?: string }
interface State { error: Error | null; key?: string }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };
  static getDerivedStateFromError(error: Error): Partial<State> { return { error }; }
  /** a different page, dataset, date or edit count gets a fresh try */
  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }
  componentDidCatch(error: Error) { console.warn(`[${this.props.label}] could not render:`, error.message); }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="panel crash" role="alert" data-testid="view-crash">
        <h3>This view couldn't render this data</h3>
        <p><b>Reason:</b> {error.message || String(error)}</p>
        <p className="hint">The rest of the app still works. Your data and saved work are unchanged.</p>
        <div className="row">
          {this.props.onReset && <button className="btn primary" onClick={this.props.onReset} data-testid="crash-reset">{this.props.resetLabel ?? 'Reset to original'}</button>}
          <button className="btn" onClick={() => this.setState({ error: null })}>Try again</button>
        </div>
      </div>
    );
  }
}

/** Test switch for the browser check (session only): sessionStorage "growth-center:crash" = a view name makes that view throw. */
export function CrashProbe({ view }: { view: string }) {
  let v: string | null = null;
  try { v = sessionStorage.getItem('growth-center:crash'); } catch { /* storage blocked */ }
  if (v === view) throw new Error(`deliberate test crash in "${view}" (sessionStorage growth-center:crash)`);
  return null;
}
