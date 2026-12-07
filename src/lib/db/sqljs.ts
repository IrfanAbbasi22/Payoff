import type { Database, SqlJsStatic } from 'sql.js';

import { migrate } from './migrations';
import type { SqlDb, SqlValue } from './sql';

/** Where the database file lives between visits (IndexedDB in the browser, memory in tests). */
export interface ByteStore {
  load(): Promise<Uint8Array | null>;
  save(bytes: Uint8Array): Promise<void>;
}

export interface SqlJsDb extends SqlDb {
  /** Write any pending changes to the store now (e.g. before the tab closes). */
  flush(): Promise<void>;
  close(): void;
}

// sql.js turns foreign keys off after export(); apply on open and after every save.
const PRAGMAS = 'PRAGMA foreign_keys = ON;';

/**
 * SqlDb on top of sql.js (SQLite compiled to WebAssembly), for the browser
 * build. sql.js is synchronous and single-connection, so every top-level call
 * and transaction runs through one queue: nothing can interleave with an open
 * transaction. The whole database is persisted to `store` shortly after each
 * write (debounced) and on flush().
 */
export async function openSqlJsDatabase(SQL: SqlJsStatic, store: ByteStore, { saveDelayMs = 30 } = {}): Promise<SqlJsDb> {
  const bytes = await store.load();
  const database: Database = bytes ? new SQL.Database(bytes) : new SQL.Database();
  database.exec(PRAGMAS);

  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  };

  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let saving: Promise<void> = Promise.resolve();
  const persist = () =>
    serial(async () => {
      if (!dirty) return;
      dirty = false;
      const data = database.export();
      database.exec(PRAGMAS);
      saving = store.save(data);
      await saving;
    });
  const markDirty = () => {
    dirty = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void persist();
    }, saveDelayMs);
  };

  const rows = <T>(sql: string, params: readonly SqlValue[] = []): T[] => {
    const stmt = database.prepare(sql);
    try {
      stmt.bind([...params]);
      const out: T[] = [];
      while (stmt.step()) out.push(stmt.getAsObject() as T);
      return out;
    } finally {
      stmt.free();
    }
  };
  const write = (sql: string, params: readonly SqlValue[] = []) => {
    database.run(sql, [...params]);
    return { changes: database.getRowsModified() };
  };

  // Handle used inside a transaction: runs directly, the queue is already held.
  const inner: SqlDb = {
    exec: async (sql) => {
      database.exec(sql);
    },
    run: async (sql, params) => write(sql, params),
    all: async <T>(sql: string, params?: readonly SqlValue[]) => rows<T>(sql, params),
    first: async <T>(sql: string, params?: readonly SqlValue[]) => rows<T>(sql, params)[0] ?? null,
    transaction: (fn) => fn(inner),
  };

  const db: SqlJsDb = {
    exec: (sql) =>
      serial(async () => {
        database.exec(sql);
        markDirty();
      }),
    run: (sql, params) =>
      serial(async () => {
        const r = write(sql, params);
        markDirty();
        return r;
      }),
    all: <T>(sql: string, params?: readonly SqlValue[]) => serial(async () => rows<T>(sql, params)),
    first: <T>(sql: string, params?: readonly SqlValue[]) => serial(async () => rows<T>(sql, params)[0] ?? null),
    transaction: (fn) =>
      serial(async () => {
        database.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(inner);
          database.exec('COMMIT');
          markDirty();
          return result;
        } catch (error) {
          database.exec('ROLLBACK');
          throw error;
        }
      }),
    flush: async () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      await persist();
      await saving;
    },
    close: () => {
      if (timer) clearTimeout(timer);
      database.close();
    },
  };
  await migrate(db);
  return db;
}
