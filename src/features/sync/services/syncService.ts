import { loansRepo } from '@/lib/db/queries/loans';
import type { SqlDb, SqlValue } from '@/lib/db/sql';
import type { ServiceContext } from '@/lib/serviceContext';
import { recalcLoan } from '@/features/loans/services/loanService';
import { mergeSyncData, normalizeSyncData, sameSyncData, SYNC_TABLES, type Row, type SyncData, type Tombstone } from '../utils/merge';

/** The file kept in the user's Google Drive (hidden app folder). */
export interface SyncDocument {
  app: 'payoff';
  kind: 'sync';
  format: 1;
  schemaVersion: number;
  updatedAt: string;
  data: SyncData;
}

/** Where the shared copy lives. Google Drive in the app; memory in tests. */
export interface RemoteStore {
  download(): Promise<SyncDocument | null>;
  upload(doc: SyncDocument): Promise<void>;
}

export interface SyncResult {
  /** This device's data changed (records from the other device arrived). */
  pulled: boolean;
  /** The shared copy was updated with this device's changes. */
  pushed: boolean;
  at: string;
}

export class SyncError extends Error {
  constructor(
    public readonly code: 'NEWER_APP' | 'BAD_REMOTE' | 'AUTH' | 'NETWORK',
    message: string,
  ) {
    super(message);
    this.name = 'SyncError';
  }
}

async function schemaVersion(db: SqlDb): Promise<number> {
  return (await db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
}

export async function readLocalSyncData(db: SqlDb): Promise<SyncData> {
  const tables = {} as SyncData['tables'];
  for (const t of SYNC_TABLES) tables[t] = await db.all<Row>(`SELECT * FROM ${t}`);
  const tombstones = await db.all<Tombstone>('SELECT table_name, row_id, deleted_at FROM sync_tombstones');
  return normalizeSyncData({ tables, tombstones });
}

/** Replace the synced tables with `data` in one transaction, then rebuild every loan's projection. */
export async function applySyncData(ctx: ServiceContext, data: SyncData): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await tx.exec('DELETE FROM scheduled_notifications; DELETE FROM installments; DELETE FROM sync_tombstones;');
    for (const t of [...SYNC_TABLES].reverse()) await tx.run(`DELETE FROM ${t}`);
    for (const t of SYNC_TABLES) {
      const known = new Set((await tx.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name));
      for (const row of data.tables[t]) {
        const cols = Object.keys(row).filter((k) => known.has(k));
        await tx.run(
          `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
          cols.map((c) => (row[c] ?? null) as SqlValue),
        );
      }
    }
    for (const ts of data.tombstones) {
      await tx.run('INSERT INTO sync_tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)', [ts.table_name, ts.row_id, ts.deleted_at]);
    }
    for (const loan of await loansRepo.list(tx)) await recalcLoan(ctx, tx, loan.id);
  });
}

function checkRemote(doc: SyncDocument, localVersion: number): SyncData {
  if (doc.app !== 'payoff' || doc.kind !== 'sync' || doc.format !== 1 || !doc.data?.tables) {
    throw new SyncError('BAD_REMOTE', 'The sync file in Google Drive is not readable. Disconnect and reconnect to start a fresh copy.');
  }
  if (doc.schemaVersion > localVersion) {
    throw new SyncError('NEWER_APP', 'Your other device has a newer version of Payoff. Update the app here to keep syncing.');
  }
  const data = doc.data;
  for (const t of SYNC_TABLES) if (!Array.isArray(data.tables[t])) data.tables[t] = [];
  if (!Array.isArray(data.tombstones)) data.tombstones = [];
  return normalizeSyncData(data);
}

/** A column default as SQLite reports it (`'yellow'`, `0`, `NULL`), as a value. */
function defaultValue(sql: string | null): SqlValue {
  if (sql === null) return null;
  const quoted = /^'((?:[^']|'')*)'$/s.exec(sql);
  if (quoted) return quoted[1]!.replace(/''/g, "'");
  return /^-?\d+(\.\d+)?$/.test(sql) ? Number(sql) : null;
}

/**
 * Give rows written by an older app the columns it didn't have yet, with this
 * schema's defaults, as the database would on insert. Otherwise such a row
 * never compares equal to ours, and every later round would apply everything again.
 */
async function fillMissingColumns(db: SqlDb, data: SyncData): Promise<SyncData> {
  for (const t of SYNC_TABLES) {
    if (data.tables[t].length === 0) continue;
    const columns = await db.all<{ name: string; dflt_value: string | null }>(`PRAGMA table_info(${t})`);
    for (const row of data.tables[t]) {
      for (const c of columns) if (!(c.name in row)) row[c.name] = defaultValue(c.dflt_value);
    }
  }
  return data;
}

/**
 * One sync round: download the shared copy, merge it with this device's data,
 * apply the result locally if anything new arrived, and upload if the shared
 * copy is behind. Safe to repeat; if two devices sync at the same moment, the
 * next round brings them together because both keep everything they have.
 */
export async function syncNow(ctx: ServiceContext, remote: RemoteStore): Promise<SyncResult> {
  const localVersion = await schemaVersion(ctx.db);
  const doc = await remote.download();
  const theirs = doc ? await fillMissingColumns(ctx.db, checkRemote(doc, localVersion)) : null;
  const mine = await readLocalSyncData(ctx.db);
  const merged = theirs ? mergeSyncData(mine, theirs) : mine;

  const pulled = !sameSyncData(merged, mine);
  if (pulled) await applySyncData(ctx, merged);
  const pushed = !theirs || !sameSyncData(merged, theirs) || doc!.schemaVersion < localVersion;
  const at = ctx.now().toISOString();
  if (pushed) await remote.upload({ app: 'payoff', kind: 'sync', format: 1, schemaVersion: localVersion, updatedAt: at, data: merged });
  return { pulled, pushed, at };
}
