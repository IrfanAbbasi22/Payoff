/**
 * node:sqlite adapter for the tests. Not imported by the app bundle.
 */
import { DatabaseSync } from 'node:sqlite';

import initSqlJs from 'sql.js';

import { CONNECTION_PRAGMAS, MIGRATIONS, migrate } from '@/lib/db/migrations';
import { openSqlJsDatabase, type ByteStore } from '@/lib/db/sqljs';
import type { SqlDb, SqlValue } from '@/lib/db/sql';

/** A migrated in-memory database; `upTo` stops at that schema version, to test a later migration. */
export async function openTestDatabase(opts: { upTo?: number } = {}): Promise<SqlDb & { close(): void }> {
  // `TEST_DB=sqljs npm test` runs the whole suite on the browser build's sql.js adapter instead.
  if (process.env.TEST_DB === 'sqljs') return openSqlJsTestDatabase();
  const database = new DatabaseSync(':memory:');
  database.exec(CONNECTION_PRAGMAS);
  let depth = 0;
  const plain = (rows: unknown[]) => rows.map((r) => ({ ...(r as object) }));
  const db: SqlDb & { close(): void } = {
    exec: async (sql) => {
      database.exec(sql);
    },
    run: async (sql, params: readonly SqlValue[] = []) => {
      const result = database.prepare(sql).run(...params);
      return { changes: Number(result.changes) };
    },
    all: async <T>(sql: string, params: readonly SqlValue[] = []) => plain(database.prepare(sql).all(...params)) as T[],
    first: async <T>(sql: string, params: readonly SqlValue[] = []) => {
      const row = database.prepare(sql).get(...params);
      return (row ? { ...(row as object) } : null) as T | null;
    },
    transaction: async (fn) => {
      if (depth > 0) return fn(db);
      depth++;
      database.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(db);
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      } finally {
        depth--;
      }
    },
    close: () => database.close(),
  };
  await migrate(db, opts.upTo === undefined ? MIGRATIONS : MIGRATIONS.filter((m) => m.version <= opts.upTo!));
  return db;
}

/** In-memory byte store standing in for IndexedDB. */
export function memoryStore(initial: Uint8Array | null = null): ByteStore & { bytes: Uint8Array | null; saves: number } {
  const store = {
    bytes: initial,
    saves: 0,
    load: async () => store.bytes,
    save: async (b: Uint8Array) => {
      store.bytes = b;
      store.saves++;
    },
  };
  return store;
}

export async function openSqlJsTestDatabase(store: ByteStore = memoryStore()) {
  return openSqlJsDatabase(await initSqlJs(), store, { saveDelayMs: 0 });
}
