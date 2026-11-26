// Saving policy, separated from React so it can be tested.
// localStorage writes are synchronous and cheap → save immediately (nothing is lost on a quick reload).
// Network stores (Supabase) are debounced; flush() runs on page hide / close so a pending change is not dropped.

import type { AppDoc } from './appDoc';
import { localStore, type DocStore, type SaveState } from './storage';

export interface Saver { schedule(doc: AppDoc): void; flush(): void; pending(): boolean }

export function makeSaver(store: DocStore, onState: (s: { state: SaveState; label: string; error?: string }) => void, delayMs = 400, backup: DocStore = localStore()): Saver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: AppDoc | null = null;
  const write = (doc: AppDoc) => {
    store.save(doc)
      .then(() => onState({ state: store.kind === 'local' ? 'local' : 'saved', label: store.label }))
      .catch(e => { backup.save(doc).catch(() => {}); onState({ state: 'error', label: 'Save failed — kept in this browser', error: String(e?.message ?? e) }); });
  };
  return {
    schedule(doc) {
      latest = doc;
      if (store.kind === 'local') { write(doc); latest = null; return; }
      onState({ state: 'saving', label: 'Saving…' });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; if (latest) { const d = latest; latest = null; write(d); } }, delayMs);
    },
    flush() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (latest) { const d = latest; latest = null; backup.save(d).catch(() => {}); write(d); }
    },
    pending: () => latest != null,
  };
}
