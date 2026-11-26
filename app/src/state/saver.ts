// Saving policy, separated from React so it can be tested.
// localStorage writes are synchronous and cheap → save immediately (nothing is lost on a quick reload).
// Network stores (Supabase) are debounced; flush() runs on page hide / close so a pending change is not dropped.
// Every change to a shared store is ALSO written to this browser at once, so an outage never loses it.
// A shared store may answer with a merged document (someone else saved meanwhile) → onMerged adopts it.

import type { AppDoc } from './appDoc';
import { localStore, SHARED_DOWN_LABEL, type DocStore, type SaveState } from './storage';

export interface Saver { schedule(doc: AppDoc): void; flush(): void; pending(): boolean }

export function makeSaver(store: DocStore, onState: (s: { state: SaveState; label: string; error?: string }) => void, delayMs = 400, backup: DocStore = localStore(), onMerged?: (doc: AppDoc) => void): Saver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: AppDoc | null = null;
  const write = (doc: AppDoc) => {
    store.save(doc)
      .then(out => {
        onState({ state: store.kind === 'local' ? 'local' : 'saved', label: store.label });
        if (out && out !== doc && onMerged && JSON.stringify(out.workspaces) !== JSON.stringify(doc.workspaces)) { backup.save(out).catch(() => {}); onMerged(out); }
      })
      .catch(e => { backup.save(doc).catch(() => {}); onState({ state: 'error', label: SHARED_DOWN_LABEL, error: String(e?.message ?? e) }); });
  };
  return {
    schedule(doc) {
      latest = doc;
      if (store.kind === 'local') { write(doc); latest = null; return; }
      backup.save(doc).catch(() => {}); // this browser's copy first: nothing is lost if the shared save fails
      onState({ state: 'saving', label: 'Saving…' });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; if (latest) { const d = latest; latest = null; write(d); } }, delayMs);
    },
    flush() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (latest) { const d = latest; latest = null; write(d); } // already in this browser (schedule)
    },
    pending: () => latest != null,
  };
}
