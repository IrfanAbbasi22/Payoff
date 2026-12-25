import type { SqlValue } from '@/lib/db/sql';

/**
 * Merge two devices' data without a server deciding who wins.
 *
 * Every record has a UUID and an updated_at (or created_at) timestamp, so the
 * merge is a union by id where the newer version of a record wins. Deletes
 * travel as soft-delete columns (payments, prepayments) or tombstones (hard
 * deletes). Activities are insert-only. The result does not depend on which
 * side is "local", so two devices that sync in any order end up identical.
 */

export type Row = Record<string, SqlValue>;

/** Synced tables in foreign-key order. Derived tables (installments) are rebuilt after a merge. */
export const SYNC_TABLES = [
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
] as const;

/** Tables whose rows belong to a loan (loan_id), dropped with it. */
const LOAN_CHILD_TABLES = ['emi_payments', 'prepayments', 'balance_adjustments', 'terms_changes', 'loan_activities'] as const;
/** Tables whose rows belong to a savings target (target_id), dropped with it. */
const TARGET_CHILD_TABLES = ['target_deposits', 'target_pauses', 'target_payouts'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

export interface Tombstone {
  table_name: string;
  row_id: string;
  deleted_at: string;
}

export interface SyncData {
  tables: Record<SyncTable, Row[]>;
  tombstones: Tombstone[];
}

export function emptySyncData(): SyncData {
  const tables = Object.fromEntries(SYNC_TABLES.map((t) => [t, []])) as unknown as SyncData['tables'];
  return { tables, tombstones: [] };
}

const str = (v: SqlValue | undefined): string => (v === null || v === undefined ? '' : String(v));

/** A record's version: when it last changed. */
export function versionOf(row: Row): string {
  return str(row.updated_at) || str(row.created_at);
}

/** Stable text form, so ties and equality checks don't depend on key order. */
function canonical(row: Row): string {
  return JSON.stringify(Object.keys(row).sort().map((k) => [k, row[k] ?? null]));
}

function newer(a: Row, b: Row): Row {
  const va = versionOf(a);
  const vb = versionOf(b);
  if (va !== vb) return va > vb ? a : b;
  return canonical(a) >= canonical(b) ? a : b;
}

export function mergeSyncData(a: SyncData, b: SyncData): SyncData {
  const tombs = new Map<string, Tombstone>();
  for (const t of [...a.tombstones, ...b.tombstones]) {
    const key = `${t.table_name}\u0000${t.row_id}`;
    const prev = tombs.get(key);
    if (!prev || t.deleted_at > prev.deleted_at) tombs.set(key, { table_name: t.table_name, row_id: t.row_id, deleted_at: t.deleted_at });
  }
  const deletedAt = (table: string, id: string) => tombs.get(`${table}\u0000${id}`)?.deleted_at;

  const out = emptySyncData();
  for (const table of SYNC_TABLES) {
    const byId = new Map<string, Row>();
    for (const row of [...(a.tables[table] ?? []), ...(b.tables[table] ?? [])]) {
      const id = str(row.id);
      if (!id) continue;
      const prev = byId.get(id);
      byId.set(id, prev ? newer(prev, row) : row);
    }
    out.tables[table] = [...byId.values()].filter((row) => {
      const gone = deletedAt(table, str(row.id));
      return gone === undefined || gone < versionOf(row);
    });
  }

  // Children of a deleted parent go with it (the database cascades the same way).
  const loanIds = new Set(out.tables.loans.map((r) => str(r.id)));
  for (const table of LOAN_CHILD_TABLES) {
    out.tables[table] = out.tables[table].filter((r) => loanIds.has(str(r.loan_id)));
  }
  const businessIds = new Set(out.tables.businesses.map((r) => str(r.id)));
  out.tables.cash_cycles = out.tables.cash_cycles.filter((r) => businessIds.has(str(r.business_id)));
  const cycleIds = new Set(out.tables.cash_cycles.map((r) => str(r.id)));
  out.tables.cash_entries = out.tables.cash_entries.filter((r) => cycleIds.has(str(r.cycle_id)));
  const personIds = new Set(out.tables.people.map((r) => str(r.id)));
  const placeIds = new Set(out.tables.places.map((r) => str(r.id)));
  const money = out.tables.money_entries.filter((r) => personIds.has(str(r.person_id)) && placeIds.has(str(r.place_id)));
  // A move is two entries; when one half is gone, the other goes too.
  const halves = new Map<string, number>();
  for (const r of money) if (r.move_id) halves.set(str(r.move_id), (halves.get(str(r.move_id)) ?? 0) + 1);
  out.tables.money_entries = money.filter((r) => !r.move_id || halves.get(str(r.move_id)) === 2);
  const dueIds = new Set(out.tables.dues.map((r) => str(r.id)));
  out.tables.due_payments = out.tables.due_payments.filter((r) => dueIds.has(str(r.due_id)));
  out.tables.due_date_changes = out.tables.due_date_changes.filter((r) => dueIds.has(str(r.due_id)));
  const targetIds = new Set(out.tables.savings_targets.map((r) => str(r.id)));
  for (const table of TARGET_CHILD_TABLES) out.tables[table] = out.tables[table].filter((r) => targetIds.has(str(r.target_id)));

  // Two devices can record the same transaction reference. Keep the first one recorded; the other becomes deleted.
  const seen = new Map<string, Row>();
  out.tables.emi_payments = out.tables.emi_payments
    .slice()
    .sort((x, y) => str(x.created_at).localeCompare(str(y.created_at)) || str(x.id).localeCompare(str(y.id)))
    .map((row) => {
      if (row.deleted_at || !row.reference) return row;
      const key = `${str(row.loan_id)}\u0000${str(row.reference)}`;
      if (!seen.has(key)) {
        seen.set(key, row);
        return row;
      }
      return { ...row, deleted_at: versionOf(row) };
    });

  for (const table of SYNC_TABLES) out.tables[table].sort((x, y) => str(x.id).localeCompare(str(y.id)));
  out.tombstones = [...tombs.values()].sort((x, y) => x.table_name.localeCompare(y.table_name) || x.row_id.localeCompare(y.row_id));
  return out;
}

export function sameSyncData(a: SyncData, b: SyncData): boolean {
  if (a.tombstones.length !== b.tombstones.length) return false;
  for (let i = 0; i < a.tombstones.length; i++) {
    const x = a.tombstones[i]!;
    const y = b.tombstones[i]!;
    if (x.table_name !== y.table_name || x.row_id !== y.row_id || x.deleted_at !== y.deleted_at) return false;
  }
  for (const table of SYNC_TABLES) {
    const xs = a.tables[table];
    const ys = b.tables[table];
    if (xs.length !== ys.length) return false;
    for (let i = 0; i < xs.length; i++) if (canonical(xs[i]!) !== canonical(ys[i]!)) return false;
  }
  return true;
}

/** Normalize a merged result so comparisons against freshly-read local data are exact. */
export function normalizeSyncData(d: SyncData): SyncData {
  return mergeSyncData(d, emptySyncData());
}
