import * as SQLite from 'expo-sqlite';

import { CONNECTION_PRAGMAS, migrate } from './migrations';
import type { SqlDb, SqlValue } from './sql';

export const DATABASE_NAME = 'payoff.db';

type Executor = Pick<SQLite.SQLiteDatabase, 'execAsync' | 'runAsync' | 'getAllAsync' | 'getFirstAsync'>;

function wrap(exec: Executor, transaction: SqlDb['transaction']): SqlDb {
  const params = (p?: readonly SqlValue[]) => (p ? [...p] : []);
  return {
    exec: (sql) => exec.execAsync(sql),
    run: async (sql, p) => {
      const result = await exec.runAsync(sql, params(p));
      return { changes: result.changes };
    },
    all: <T>(sql: string, p?: readonly SqlValue[]) => exec.getAllAsync<T>(sql, params(p)),
    first: <T>(sql: string, p?: readonly SqlValue[]) => exec.getFirstAsync<T>(sql, params(p)),
    transaction,
  };
}

/** Wrap an expo-sqlite database. Transactions use an exclusive connection so no other query can interleave. */
export function fromExpoDatabase(database: SQLite.SQLiteDatabase): SqlDb {
  const root: SqlDb = wrap(database, async (fn) => {
    let result: unknown;
    await database.withExclusiveTransactionAsync(async (txn) => {
      const tx: SqlDb = wrap(txn, (inner) => inner(tx));
      result = await fn(tx);
    });
    return result as never;
  });
  return root;
}

let opening: Promise<SqlDb> | null = null;

/** Open (once), configure and migrate the on-device database. */
export function getDatabase(): Promise<SqlDb> {
  if (!opening) {
    opening = (async () => {
      const database = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await database.execAsync(CONNECTION_PRAGMAS);
      const db = fromExpoDatabase(database);
      await migrate(db);
      return db;
    })().catch((error: unknown) => {
      opening = null;
      throw error;
    });
  }
  return opening;
}
