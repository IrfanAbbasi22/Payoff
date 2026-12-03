import { openSqlJsDatabase, type ByteStore, type SqlJsDb } from './sqljs';
import type { SqlDb } from './sql';

/**
 * The on-device copy of the data: SQLite compiled to WebAssembly (sql.js),
 * with the database file kept in IndexedDB. It makes the app work offline and
 * open instantly; Google Drive holds the shared copy (see src/features/sync).
 */
export const DATABASE_NAME = 'payoff.db';

const IDB_NAME = 'payoff';
const IDB_STORE = 'files';

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open browser storage'));
  });
}

function request<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return idb().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const tx = database.transaction(IDB_STORE, mode);
        const req = fn(tx.objectStore(IDB_STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error ?? new Error('Browser storage error'));
      }),
  );
}

export const indexedDbStore: ByteStore = {
  load: async () => {
    const value = await request<unknown>('readonly', (s) => s.get(DATABASE_NAME));
    return value instanceof Uint8Array ? value : value instanceof ArrayBuffer ? new Uint8Array(value) : null;
  },
  save: async (bytes) => {
    await request('readwrite', (s) => s.put(bytes, DATABASE_NAME));
  },
};

/** Only one tab may own the database, or the tabs would overwrite each other's saves. */
async function claimTab(): Promise<void> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks) return;
  await new Promise<void>((resolve, reject) => {
    void locks.request('payoff-db', { ifAvailable: true }, (lock) => {
      if (!lock) {
        reject(new Error('Payoff is already open in another tab or window. Close it there, then reload this page.'));
        return undefined;
      }
      resolve();
      return new Promise<void>(() => undefined); // hold until the tab closes
    });
  });
}

/** Ask the browser not to evict our storage under pressure (matters most on iOS). */
async function persistStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Not supported or refused: data is still synced to Drive.
  }
}

let opening: Promise<SqlJsDb> | null = null;

export function getDatabase(): Promise<SqlDb> {
  if (!opening) {
    opening = (async () => {
      await claimTab();
      void persistStorage();
      // Loaded on demand: the WebAssembly build is large and only needed in the browser.
      const { default: initSqlJs } = await import('sql.js/dist/sql-wasm-inline.js');
      const SQL = await initSqlJs();
      const db = await openSqlJsDatabase(SQL, indexedDbStore);
      const flush = () => void db.flush();
      window.addEventListener('pagehide', flush);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush();
      });
      return db;
    })().catch((error: unknown) => {
      opening = null;
      throw error;
    });
  }
  return opening;
}
