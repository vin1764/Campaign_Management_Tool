// A right-side drawer: the place for details and edit forms (lists stay one line per item). Esc or ✕ closes it.
import { useEffect, type ReactNode } from 'react';

export function Drawer({ title, onClose, children, footer, testid = 'drawer' }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; testid?: string }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="drawer-wrap" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" data-testid={testid} onClick={e => e.stopPropagation()}>
        <header className="drawer-head"><div className="drawer-title">{title}</div><button className="btn icon" aria-label="Close" onClick={onClose} data-testid="drawer-close">✕</button></header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-foot">{footer}</footer>}
      </aside>
    </div>
  );
}
