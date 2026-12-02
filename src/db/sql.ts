/**
 * Minimal async SQL interface the repositories depend on. The app uses the
 * expo-sqlite adapter; tests use an in-memory node:sqlite adapter, so all
 * repository and service code runs unchanged in Jest.
 */
export type SqlValue = string | number | null;

export interface SqlDb {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlValue[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  first<T>(sql: string, params?: readonly SqlValue[]): Promise<T | null>;
  /**
   * Run `fn` in one exclusive transaction: every write inside commits
   * together or not at all. Calling it on the transaction handle nests into
   * the same transaction.
   */
  transaction<T>(fn: (tx: SqlDb) => Promise<T>): Promise<T>;
}
