// Building blocks of the clarity-first layout: one verdict line per screen, at most four tiles, and collapsed
// "Details" for secondary content (open/closed remembered per browser).
import { useState, type ReactNode } from 'react';
import type { About } from '../copilot/sections';
import { AskButton } from './AskButton';
/** The one verdict line of a screen. The date and the phase are in the top bar only (no fact twice on a screen). */
export function Verdict({ text, testid = 'verdict' }: { text: ReactNode; testid?: string }) {
  return (
    <div className="verdict" data-testid={testid}>
      <p>{text}</p>
    </div>
  );
}

export type Tone = 'good' | 'bad' | 'warn' | 'neutral';

/** One KPI: a big number and ONE status line, coloured against the goal (grey when there is no goal). */
export function Tile({ testid, label, value, status, tone, statusTestid }: { testid: string; label: ReactNode; value: ReactNode; status: ReactNode; tone: Tone; statusTestid?: string }) {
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

/** The "i" next to a card title: explanations, formulas and definitions live here, never as page text. */
export function Info({ text, testid }: { text: string; testid?: string }) {
  return <span className="info-i" tabIndex={0} role="img" aria-label={text} title={text} data-testid={testid}>i</span>;
}

/** A card whose title is a computed finding (≤ 8 words). No subtitle: `info` becomes the "i" tooltip next to the title. */
export function Card({ title, info, testid, children, className = '', actions, footer, ask }: { title: ReactNode; info?: string; testid?: string; children: ReactNode; className?: string; actions?: ReactNode; footer?: ReactNode; ask?: About }) {
  return (
    <div className={`panel card ${className}`} data-testid={testid}>
      <header className="card-header">
        <div className="ch-text"><h3>{title}{info && <Info text={info} />}</h3></div>
        {(actions || ask) && <div className="ch-actions">{actions}{ask && <AskButton about={ask} />}</div>}
      </header>
      {children}
      {footer && <footer className="card-footer">{footer}</footer>}
    </div>
  );
}
