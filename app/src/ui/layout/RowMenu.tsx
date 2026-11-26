// The "⋯" menu at the right end of a row: secondary actions, so a row shows at most one visible button.
import { useEffect, useRef, useState } from 'react';

export interface MenuItem { label: string; onClick: () => void; testid?: string; danger?: boolean }

export function RowMenu({ items, testid, label = 'More actions' }: { items: MenuItem[]; testid?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!items.length) return null;
  return (
    <div className="row-menu" ref={ref}>
      <button className="btn icon" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} data-testid={testid} onClick={() => setOpen(o => !o)}>⋯</button>
      {open && <div className="row-menu-list" role="menu">
        {items.map(it => <button key={it.label} role="menuitem" className={it.danger ? 'danger' : ''} data-testid={it.testid} onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>)}
      </div>}
    </div>
  );
}
