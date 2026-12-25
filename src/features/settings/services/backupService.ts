import { loansRepo } from '@/lib/db/queries/loans';
import type { SqlDb, SqlValue } from '@/lib/db/sql';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';
import { recalcLoan } from '@/features/loans/services/loanService';

/** Tables in foreign-key order. Notification bookkeeping is device-specific and not backed up. */
export const BACKUP_TABLES = [
  'loans',
  'emi_payments',
  'prepayments',
  'balance_adjustments',
  'terms_changes',
  'loan_activities',
  'businesses',
  'cash_cycles',
  'cash_entries',
  'people',
  'places',
  'money_entries',
  'dues',
  'due_payments',
  'due_date_changes',
  'credit_cards',
  'sticky_notes',
  'savings_targets',
  'target_deposits',
  'target_pauses',
  'target_payouts',
  'app_settings',
] as const;

type Row = Record<string, SqlValue>;

export interface BackupFile {
  app: 'payoff';
  format: 1;
  schemaVersion: number;
  exportedAt: string;
  tables: Record<(typeof BACKUP_TABLES)[number], Row[]>;
}

export interface BackupSummary {
  loans: number;
  payments: number;
  prepayments: number;
  exportedAt: string;
}

async function schemaVersion(db: SqlDb): Promise<number> {
  return (await db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
}

/** Everything needed to rebuild the app's data on another phone. Derived tables are rebuilt on restore. */
export async function createBackup(ctx: ServiceContext): Promise<BackupFile> {
  const tables = {} as BackupFile['tables'];
  for (const t of BACKUP_TABLES) tables[t] = await ctx.db.all<Row>(`SELECT * FROM ${t}`);
  return { app: 'payoff', format: 1, schemaVersion: await schemaVersion(ctx.db), exportedAt: ctx.now().toISOString(), tables };
}

export function summarizeBackup(b: BackupFile): BackupSummary {
  return {
    loans: b.tables.loans.length,
    payments: b.tables.emi_payments.filter((r) => r.deleted_at === null || r.deleted_at === undefined).length,
    prepayments: b.tables.prepayments.filter((r) => r.deleted_at === null || r.deleted_at === undefined).length,
    exportedAt: b.exportedAt,
  };
}

/** Parse and sanity-check a backup file's text without touching the database. */
export async function parseBackup(ctx: ServiceContext, text: string): Promise<BackupFile> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ServiceError('VALIDATION', 'That file is not a Payoff backup (it is not valid JSON).');
  }
  const b = data as Partial<BackupFile> | null;
  if (!b || b.app !== 'payoff' || b.format !== 1 || typeof b.tables !== 'object' || b.tables === null) {
    throw new ServiceError('VALIDATION', 'That file is not a Payoff backup.');
  }
  const current = await schemaVersion(ctx.db);
  if (typeof b.schemaVersion !== 'number' || b.schemaVersion > current) {
    throw new ServiceError('VALIDATION', 'This backup was made by a newer version of Payoff. Update the app, then restore.');
  }
  const tables = b.tables as Record<string, unknown>;
  for (const t of BACKUP_TABLES) {
    // Backups from before a table existed (e.g. the cash book) simply have none of its rows.
    if (tables[t] === undefined) tables[t] = [];
    const rows = tables[t];
    if (!Array.isArray(rows) || rows.some((r) => typeof r !== 'object' || r === null || Array.isArray(r))) {
      throw new ServiceError('VALIDATION', `The backup is damaged (table ${t}).`);
    }
  }
  return b as BackupFile;
}

/**
 * Replace all data with the backup's, in one transaction: if any row fails
 * (constraint, damaged value) nothing changes. Returns the restored summary.
 */
export async function restoreBackup(ctx: ServiceContext, backup: BackupFile): Promise<BackupSummary> {
  await ctx.db.transaction(async (tx) => {
    await tx.exec('DELETE FROM scheduled_notifications; DELETE FROM installments;');
    for (const t of [...BACKUP_TABLES].reverse()) await tx.run(`DELETE FROM ${t}`);
    for (const t of BACKUP_TABLES) {
      const known = new Set((await tx.all<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name));
      for (const row of backup.tables[t]) {
        // Only columns this schema knows: older backups miss newer columns (defaults apply), unknown keys are ignored.
        const cols = Object.keys(row).filter((k) => known.has(k));
        if (cols.length === 0) continue;
        await tx.run(
          `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
          cols.map((c) => normalize(row[c])),
        );
      }
    }
    for (const loan of await loansRepo.list(tx)) await recalcLoan(ctx, tx, loan.id);
  });
  return summarizeBackup(backup);
}

function normalize(v: unknown): SqlValue {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  throw new ServiceError('VALIDATION', 'The backup is damaged (unexpected value).');
}
