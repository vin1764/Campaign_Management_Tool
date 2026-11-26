// Building blocks of the clarity-first layout: one verdict line per screen, at most four tiles, and collapsed
// "Details" for secondary content (open/closed remembered per browser).
import { useState, type ReactNode } from 'react';

const PHASE_LABEL = { 'pre-event': 'Pre-event', 'event-days': 'Event days', 'post-event': 'Post-event' } as const;

export function Verdict({ text, asOf, phase, testid = 'verdict' }: { text: ReactNode; asOf: string; phase: keyof typeof PHASE_LABEL; testid?: string }) {
  return (
    <div className="verdict" data-testid={testid}>
      <p>{text}</p>
      <span className="when">As of {asOf} (IST) · <span className={`phase ${phase}`} data-testid="phase">{PHASE_LABEL[phase]}</span></span>
    </div>
  );
}

export type Tone = 'good' | 'bad' | 'warn' | 'neutral';

/** One KPI: a big number and ONE status line, coloured against the goal (grey when there is no goal). */
export function Tile({ testid, label, value, status, tone, statusTestid }: { testid: string; label: string; value: ReactNode; status: ReactNode; tone: Tone; statusTestid?: string }) {
  return (
    <div className={`tile ${tone}`} data-testid={testid}>
      <div className="k">{label}</div>
      <div className="v">{value}</div>
      <div className={`s ${tone}`} data-testid={statusTestid}>{status}</div>
    </div>
  );
}

const KEY = (id: string) => `growth-center:details:${id}`;
const readOpen = (id: string) => { try { return localStorage.getItem(KEY(id)) === '1'; } catch { return false; } };

/** Secondary content, closed by default; the open/closed state is remembered in this browser. */
export function Details({ id, summary, children }: { id: string; summary: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(() => readOpen(id));
  return (
    <details className="more" open={open} data-details={id}
      onToggle={e => { const o = (e.currentTarget as HTMLDetailsElement).open; setOpen(o); try { localStorage.setItem(KEY(id), o ? '1' : '0'); } catch { /* blocked */ } }}>
      <summary data-testid={`details-${id}`}>{summary}</summary>
      {open && <div className="more-body">{children}</div>}
    </details>
  );
}

/** A card whose title is a computed finding. */
export function Card({ title, sub, testid, children, className = '', actions, footer }: { title: ReactNode; sub?: ReactNode; testid?: string; children: ReactNode; className?: string; actions?: ReactNode; footer?: ReactNode }) {
  return (
    <div className={`panel card ${className}`} data-testid={testid}>
      <header className="card-header">
        <div className="ch-text"><h3>{title}</h3>{sub && <div className="ch-sub">{sub}</div>}</div>
        {actions && <div className="ch-actions">{actions}</div>}
      </header>
      {children}
      {footer && <footer className="card-footer">{footer}</footer>}
    </div>
  );
}
