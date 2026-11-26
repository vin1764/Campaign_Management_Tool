// ONE layout system for every screen: rows with text left and actions right, card headers and footers with fixed
// action positions, and a single button scale. A button never sits inside or after a sentence.
// Spacing comes from 4/8/12/16/24/32 and type from 12/13/14/16/20/28 (see the tokens in styles.css).
import type { ReactNode } from 'react';

export { Card, Details, Tile, Verdict, type Tone } from '../Layout';

/** A row: [optional fixed-width lead] [title + one muted line, wraps] [actions, right-aligned, vertically centred]. */
export function ActionRow({ lead, title, sub, actions, testid, className = '' }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; actions?: ReactNode; testid?: string; className?: string }) {
  return (
    <div className={`action-row ${lead != null ? 'has-lead' : ''} ${className}`} data-testid={testid}>
      {lead != null && <div className="ar-lead">{lead}</div>}
      <div className="ar-text">
        <div className="ar-title">{title}</div>
        {sub && <div className="ar-sub">{sub}</div>}
      </div>
      {actions && <div className="ar-actions">{actions}</div>}
    </div>
  );
}

/** A list of ActionRows with hairline dividers. */
export function ActionList({ children, testid }: { children: ReactNode; testid?: string }) {
  return <div className="action-list" data-testid={testid}>{children}</div>;
}

/** Card header: title (+ subtitle) left, card-level actions right, on one baseline. */
export function CardHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="card-header">
      <div className="ch-text"><h3>{title}</h3>{sub && <div className="ch-sub">{sub}</div>}</div>
      {actions && <div className="ch-actions">{actions}</div>}
    </header>
  );
}

/** Card footer: secondary actions, then the primary action rightmost. */
export function CardFooter({ children }: { children: ReactNode }) {
  return <footer className="card-footer">{children}</footer>;
}
