/**
 * node:sqlite adapter for Jest. Not imported by the app bundle.
 */
import { DatabaseSync } from 'node:sqlite';

import { CONNECTION_PRAGMAS, migrate } from '../migrations';
import type { SqlDb, SqlValue } from '../sql';

export async function openTestDatabase(): Promise<SqlDb & { close(): void }> {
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
  await migrate(db);
  return db;
}
