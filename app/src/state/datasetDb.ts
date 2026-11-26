// Uploaded dataset storage: IndexedDB (a parsed workbook is several MB — too big for localStorage).
// One slot: the currently active upload. "Reset to original" deletes it.

import type { SourcePack } from '../engine/data';

export interface StoredUpload { slot: 'upload'; key: string; fileName: string; uploadedAt: string; pack: SourcePack }

const DB = 'risa-growth-center';
const STORE = 'datasets';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'slot' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result as T);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally { db.close(); }
}

export const getUpload = () => tx<StoredUpload | undefined>('readonly', s => s.get('upload'));
export const putUpload = (u: Omit<StoredUpload, 'slot'>) => tx<IDBValidKey>('readwrite', s => s.put({ slot: 'upload', ...u }));
export const deleteUpload = () => tx<undefined>('readwrite', s => s.delete('upload'));

/** Stable key for an uploaded file: same bytes → same workspace. */
export async function fileKey(bytes: ArrayBuffer): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'upload:' + [...h.slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
}
